// shared/prodAlignment.js
// Body of migration v5 (CHG-029) "PROD alignment": brings data written by older app versions in line with what the
// current app computes. Runs inside the migration transaction; the post-check throws (→ full rollback) if anything is
// still out of line. Idempotent: a second run changes nothing.
//
//   1. INVOICE STATUS — raised to what the linked payments say (same function the app uses: computeInvoiceStatus):
//        total = 0 → paid · linked payments ≥ total → paid · linked payments > 0 → partially_paid · else awaiting_payment.
//      It only RAISES a status (awaiting → partially → paid). It never lowers one: a stored `paid` stays `paid`
//      (a deliberate manual "paid", or an overpaid invoice) and a stored `overdue` stays; `overdue` is never set here —
//      the app's daily check does that, and only for customers with reminders switched on.
//   2. NOTIFICATION AMOUNTS — rows of type `customer` / `invoice_overdue` that carry an invoice number of THE SAME account:
//      pending_amount = invoice total − payments linked to that invoice (never below 0). Text, read state: untouched.
//   3. DOCUMENT COUNTERS — document_sequences.last_number is raised to the highest existing number (never lowered), so
//      a new document can never take a number that already exists.
//   4. LEGACY TABLES — the four empty `reusable_*_numbers` tables of the old app are dropped (only when empty: a table
//      that still holds rows is kept and reported). `migration_history` is kept on purpose (rollback to the old app).
const { toMilli, computeInvoiceStatus } = require('./invoiceTotals');

const RANK = { awaiting_payment: 0, overdue: 0, partially_paid: 1, paid: 2 };
const rank = (status) => RANK[status] ?? 0;

const SEQUENCES = [
  ['invoice', 'invoices', 'invoice_id'],
  ['quick_sale', 'quick_sales', 'qs_id'],
  ['customer_order', 'customer_orders', 'order_id'],
  ['supplier_order', 'supplier_orders', 'order_id'],
];
const LEGACY_TABLES = ['reusable_invoice_numbers', 'reusable_quick_sale_numbers', 'reusable_customer_order_numbers', 'reusable_supplier_order_numbers'];

const numberOf = (id) => parseInt(String(id ?? '').replace(/\D+/g, ''), 10) || 0;

/**
 * @param {import('better-sqlite3').Database} db
 * @returns {{ statusChanges: Array, notificationsFixed: number, sequencesRaised: Array, tablesDropped: string[], tablesKept: string[] }}
 */
function alignProdData(db) {
  const result = { statusChanges: [], notificationsFixed: 0, sequencesRaised: [], tablesDropped: [], tablesKept: [] };

  const paid = new Map(
    db.prepare('SELECT linked_invoice_id AS id, SUM(jama_amount) AS p FROM customer_jama_account WHERE linked_invoice_id IS NOT NULL GROUP BY 1').all()
      .map((r) => [r.id, r.p])
  );
  const totalPaid = (invoiceId) => paid.get(invoiceId) || 0;

  // 1. invoice status (raise only)
  const setStatus = db.prepare('UPDATE invoices SET status = ? WHERE invoice_id = ?');
  for (const inv of db.prepare('SELECT invoice_id, grand_total, status FROM invoices').all()) {
    const want = computeInvoiceStatus({ grandTotal: inv.grand_total, totalPaid: totalPaid(inv.invoice_id) });
    if (rank(want) > rank(inv.status)) {
      setStatus.run(want, inv.invoice_id);
      result.statusChanges.push({ invoice_id: inv.invoice_id, from: inv.status, to: want });
    }
  }

  // 2. notification amounts
  const getInvoice = db.prepare('SELECT grand_total FROM invoices WHERE invoice_id = ? AND customer_id = ?');
  const setAmount = db.prepare('UPDATE notifications SET pending_amount = ? WHERE id = ?');
  const wantedAmount = (n) => {
    const inv = getInvoice.get(n.invoice_no, n.account_id);
    return inv ? Math.max(0, toMilli(inv.grand_total) - toMilli(totalPaid(n.invoice_no))) / 1000 : null;
  };
  const notifications = () => db.prepare("SELECT id, account_id, invoice_no, pending_amount FROM notifications WHERE type IN ('customer', 'invoice_overdue') AND invoice_no IS NOT NULL").all();
  for (const n of notifications()) {
    const want = wantedAmount(n);
    if (want !== null && toMilli(n.pending_amount) !== toMilli(want)) {
      setAmount.run(want, n.id);
      result.notificationsFixed++;
    }
  }

  // 3. document counters (raise only)
  for (const [type, table, column] of SEQUENCES) {
    const highest = db.prepare(`SELECT ${column} AS v FROM ${table}`).all().reduce((m, r) => Math.max(m, numberOf(r.v)), 0);
    const row = db.prepare('SELECT last_number AS n FROM document_sequences WHERE doc_type = ?').get(type);
    if (!row) {
      db.prepare('INSERT INTO document_sequences (doc_type, last_number) VALUES (?, ?)').run(type, highest);
      result.sequencesRaised.push({ doc_type: type, from: null, to: highest });
    } else if (row.n < highest) {
      db.prepare('UPDATE document_sequences SET last_number = ? WHERE doc_type = ?').run(highest, type);
      result.sequencesRaised.push({ doc_type: type, from: row.n, to: highest });
    }
  }

  // 4. legacy tables of the old app (only when empty)
  for (const table of LEGACY_TABLES) {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)) continue;
    if (db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get().c === 0) {
      db.exec(`DROP TABLE ${table}`);
      result.tablesDropped.push(table);
    } else {
      result.tablesKept.push(table);
    }
  }

  // 5. post-check: abort (the migration transaction rolls back) if anything is still out of line
  for (const inv of db.prepare('SELECT invoice_id, grand_total, status FROM invoices').all()) {
    const want = computeInvoiceStatus({ grandTotal: inv.grand_total, totalPaid: totalPaid(inv.invoice_id) });
    if (rank(want) > rank(inv.status)) throw new Error(`PROD alignment: invoice ${inv.invoice_id} is still stored as ${inv.status} but its payments say ${want}`);
  }
  for (const n of notifications()) {
    const want = wantedAmount(n);
    if (want !== null && toMilli(n.pending_amount) !== toMilli(want)) throw new Error(`PROD alignment: notification ${n.id} (${n.invoice_no}) amount is still ${n.pending_amount}, expected ${want}`);
  }
  for (const [type, table, column] of SEQUENCES) {
    const highest = db.prepare(`SELECT ${column} AS v FROM ${table}`).all().reduce((m, r) => Math.max(m, numberOf(r.v)), 0);
    const row = db.prepare('SELECT last_number AS n FROM document_sequences WHERE doc_type = ?').get(type);
    if (!row || row.n < highest) throw new Error(`PROD alignment: counter "${type}" is behind the highest existing number ${highest}`);
  }
  for (const table of result.tablesDropped) {
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)) throw new Error(`PROD alignment: table ${table} was not dropped`);
  }

  return result;
}

module.exports = { alignProdData, LEGACY_TABLES, SEQUENCES };
