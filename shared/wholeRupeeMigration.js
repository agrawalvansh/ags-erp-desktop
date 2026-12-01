// shared/wholeRupeeMigration.js
// Body of migration v4 (CHG-003, narrowed by CHG-028): turn the customer-side AMOUNTS OWED / PAID into whole rupees
// (half-up): invoice totals, customer ledger Maal, customer payments (+ quick-sale totals), so the screens can never
// disagree with the database by paise.
//
//   • RATES AND OLD DOCUMENTS ARE FROZEN (CHG-028, owner decision 2026-11): product prices, line rates on invoices /
//     quick sales / orders, and the packing / freight / riksha charges of existing invoices are NOT rounded.
//     Rates may carry decimals (CHG-027); an old document stays exactly as it was saved.
//   • Supplier ledger tables are NOT touched.
//   • An invoice's ledger row is (invoice number AND the invoice's customer): another customer's manual entry that
//     happens to carry the same number is never overwritten (found on PROD: E-37).
//   • Idempotent: a second run changes nothing.
//   • Runs inside the migration transaction; the post-check throws (→ full rollback) if any
//     paise is left in a target column.
const { toMilli, roundToWhole, statusAfterTotalChange } = require('./invoiceTotals');

const TARGETS = [
  ['customer_maal_account', ['maal_amount']],
  ['customer_jama_account', ['jama_amount']],
  ['invoices', ['grand_total']],
  ['quick_sales', ['total']],
];

const hasPaise = (v) => v !== null && v !== undefined && toMilli(v) % 1000 !== 0;

/**
 * @param {import('better-sqlite3').Database} db
 * @returns {{ perColumn: Object<string, number>, total: number, invoicesTouched: string[], statusChanges: Array }}
 */
function roundAllMoneyToWhole(db) {
  const perColumn = {};
  let total = 0;

  // Invoices whose total or whose linked payments change (their status/ledger must be re-evaluated)
  const touched = new Set();
  const invoiceWithPaise = db.prepare('SELECT invoice_id, grand_total FROM invoices').all()
    .filter((r) => hasPaise(r.grand_total));
  invoiceWithPaise.forEach((r) => touched.add(r.invoice_id));
  db.prepare('SELECT linked_invoice_id, jama_amount FROM customer_jama_account WHERE linked_invoice_id IS NOT NULL').all()
    .filter((r) => hasPaise(r.jama_amount))
    .forEach((r) => touched.add(r.linked_invoice_id));

  // 1. round every target column
  for (const [table, cols] of TARGETS) {
    for (const col of cols) {
      const rows = db.prepare(`SELECT rowid AS rid, ${col} AS v FROM ${table} WHERE ${col} IS NOT NULL`).all()
        .filter((r) => hasPaise(r.v));
      const upd = db.prepare(`UPDATE ${table} SET ${col} = ? WHERE rowid = ?`);
      rows.forEach((r) => upd.run(roundToWhole(r.v), r.rid));
      if (rows.length) perColumn[`${table}.${col}`] = rows.length;
      total += rows.length;
    }
  }

  // 2. re-establish ledger == invoice, status and notification amounts for the touched invoices
  const getInvoice = db.prepare('SELECT invoice_id, customer_id, grand_total, status FROM invoices WHERE invoice_id = ?');
  const getPaid = db.prepare('SELECT COALESCE(SUM(jama_amount), 0) AS paid FROM customer_jama_account WHERE linked_invoice_id = ?');
  const setMaal = db.prepare('UPDATE customer_maal_account SET maal_amount = ? WHERE maal_invoice_no = ? AND customer_id = ?');
  const setStatus = db.prepare('UPDATE invoices SET status = ? WHERE invoice_id = ?');
  const setNotif = db.prepare("UPDATE notifications SET pending_amount = ? WHERE invoice_no = ? AND account_id = ? AND type IN ('invoice_overdue', 'customer')");
  const statusChanges = [];
  for (const id of touched) {
    const inv = getInvoice.get(id);
    if (!inv) continue;
    const paid = getPaid.get(id).paid;
    setMaal.run(inv.grand_total, id, inv.customer_id);
    const status = statusAfterTotalChange({ grandTotal: inv.grand_total, totalPaid: paid, currentStatus: inv.status });
    if (status !== inv.status) {
      setStatus.run(status, id);
      statusChanges.push({ invoice_id: id, from: inv.status, to: status });
    }
    setNotif.run(Math.max(0, inv.grand_total - paid), id, inv.customer_id);
  }

  // 3. post-check: nothing with paise may remain; otherwise abort (migration transaction rolls back)
  for (const [table, cols] of TARGETS) {
    for (const col of cols) {
      const left = db.prepare(`SELECT ${col} AS v FROM ${table} WHERE ${col} IS NOT NULL`).all().filter((r) => hasPaise(r.v)).length;
      if (left) throw new Error(`Whole-rupee migration left ${left} fractional value(s) in ${table}.${col}`);
    }
  }

  return { perColumn, total, invoicesTouched: [...touched], statusChanges };
}

module.exports = { roundAllMoneyToWhole, TARGETS };
