// shared/settleInvoices.js  (CHG-033)
// One-off helper: for the accounts the owner approved, whose customer balance is ₹0 (or in credit), mark their
// still-unpaid invoices as PAID.
//
//   • It changes ONE thing: invoices.status → 'paid'. No payment row is linked, split, moved, added or removed; no
//     ledger amount, invoice total or invoice line changes. (A post-check proves it; on any difference the transaction
//     rolls back.) The app's own cleanup for a paid invoice is mirrored: its overdue / reminder notifications go.
//   • An approved account is only touched if it STILL qualifies when the script runs: balance = Σ Maal − Σ payments
//     ≤ ₹0.50. An account that no longer qualifies (it owes money again, or does not exist) is skipped and reported.
//   • Dry run by default (apply:false writes nothing).
//   • Honest limitation: "paid" is a stored label. If somebody later adds / changes / deletes a payment of such an
//     invoice, or edits the invoice, the app recalculates its status from the LINKED payments and it can show
//     "awaiting" / "partial" again — it is not a lock.
const crypto = require('crypto');

const hashRows = (db, sql) => crypto.createHash('sha256').update(JSON.stringify(db.prepare(sql).all())).digest('hex');

// everything that must NOT change: ledger, payments, invoices except their status, invoice lines, customers
const untouchedFingerprint = (db) => [
  hashRows(db, 'SELECT * FROM customer_maal_account ORDER BY rowid'),
  hashRows(db, 'SELECT * FROM customer_jama_account ORDER BY rowid'),
  hashRows(db, 'SELECT invoice_id, customer_id, invoice_date, remark, packing, freight, riksha, grand_total, invoice_time, is_private_note, payment_due_days FROM invoices ORDER BY rowid'),
  hashRows(db, 'SELECT * FROM invoice_items ORDER BY rowid'),
  hashRows(db, 'SELECT * FROM customers ORDER BY rowid'),
].join('|');

/** Parses "AGS-C-3, AGS-C-4" or a file's text (one id per line, # starts a comment) into unique ids. */
function parseAccountIds(text) {
  const ids = String(text || '').split(/\r?\n/).flatMap((line) => line.replace(/#.*$/, '').split(/[,;\s]+/)).map((s) => s.trim()).filter(Boolean);
  return [...new Set(ids)];
}

/**
 * @param {import('better-sqlite3').Database} db
 * @param {{ accounts: string[], apply?: boolean, tolerance?: number }} options
 */
function settleInvoices(db, { accounts, apply = false, tolerance = 0.5 }) {
  const ids = [...new Set((accounts || []).map((a) => String(a).trim()).filter(Boolean))];
  const getCustomer = db.prepare('SELECT customer_id, name FROM customers WHERE customer_id = ?');
  const balanceOf = db.prepare(`SELECT COALESCE((SELECT SUM(maal_amount) FROM customer_maal_account WHERE customer_id = @c), 0)
                                - COALESCE((SELECT SUM(jama_amount) FROM customer_jama_account WHERE customer_id = @c), 0) AS b`);
  const unpaid = db.prepare(`SELECT invoice_id, invoice_date, grand_total, status FROM invoices
                             WHERE customer_id = ? AND status != 'paid' ORDER BY invoice_date, invoice_id`);

  const plan = ids.map((customer_id) => {
    const cust = getCustomer.get(customer_id);
    if (!cust) return { customer_id, name: null, balance: null, outcome: 'skipped', reason: 'account not found', invoices: [] };
    const balance = Math.round(balanceOf.get({ c: customer_id }).b * 1000) / 1000;
    if (balance > tolerance) return { customer_id, name: cust.name.trim(), balance, outcome: 'skipped', reason: `still owes ₹${balance}`, invoices: [] };
    return { customer_id, name: cust.name.trim(), balance, outcome: 'settle', reason: '', invoices: unpaid.all(customer_id) };
  });

  const result = { plan, applied: false, invoicesSet: 0, notificationsCleared: 0 };
  if (!apply) return result;

  const setPaid = db.prepare("UPDATE invoices SET status = 'paid' WHERE invoice_id = ? AND customer_id = ? AND status != 'paid'");
  const getMaalId = db.prepare('SELECT id FROM customer_maal_account WHERE maal_invoice_no = ? AND customer_id = ?');
  const clearNotification = db.prepare('DELETE FROM notifications WHERE reminder_key = ?');
  const allStatuses = () => JSON.stringify(db.prepare('SELECT invoice_id, status FROM invoices ORDER BY rowid').all());

  db.transaction(() => {
    const fingerprint = untouchedFingerprint(db);
    const statusesBefore = new Map(JSON.parse(allStatuses()).map((r) => [r.invoice_id, r.status]));
    const touched = new Set();
    for (const account of plan) {
      if (account.outcome !== 'settle') continue;
      for (const inv of account.invoices) {
        result.invoicesSet += setPaid.run(inv.invoice_id, account.customer_id).changes;
        touched.add(inv.invoice_id);
        // what the app does when an invoice becomes paid: its overdue notice and the daily-scan notice go
        result.notificationsCleared += clearNotification.run(`overdue_invoice_${inv.invoice_id}`).changes;
        const maal = getMaalId.get(inv.invoice_id, account.customer_id);
        if (maal) result.notificationsCleared += clearNotification.run(`customer:maal:${maal.id}`).changes;
      }
    }
    // post-check: only the status of the planned invoices changed; money, payments, lines untouched
    if (untouchedFingerprint(db) !== fingerprint) throw new Error('Settle aborted: something other than invoice status changed');
    for (const row of db.prepare('SELECT invoice_id, status FROM invoices').all()) {
      const was = statusesBefore.get(row.invoice_id);
      if (!touched.has(row.invoice_id) && row.status !== was) throw new Error(`Settle aborted: invoice ${row.invoice_id} changed but was not planned`);
      if (touched.has(row.invoice_id) && row.status !== 'paid') throw new Error(`Settle aborted: invoice ${row.invoice_id} is not paid`);
    }
  })();
  result.applied = true;
  return result;
}

module.exports = { settleInvoices, parseAccountIds, untouchedFingerprint };
