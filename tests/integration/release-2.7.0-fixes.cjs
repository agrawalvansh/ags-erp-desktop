// Integration test for the bugs found by the 2.7.0 release review (real db.js + ipcHandlers.js inside Electron):
//   A-07  changing the customer of an invoice moves its linked payments with it
//   R-02  a payment can only be linked to an invoice of the SAME customer
//   R-03  invoice- / order-linked payments cannot be edited as manual payments; edits are scoped to the customer
//   R-04  bulk delete recalculates the status of invoices whose payments went, and removes a deleted invoice's payments
//   R-06  a typed ledger number may not be a number that a future invoice will get
//   E-04  the whole customer / supplier list is returned when no limit is sent
//   R-08  the overdue notice follows an invoice that moves to another customer / changes its total
//   A-06  editing a customer / supplier without sending the reminder fields keeps the reminders
//   npm run test:integration:release-fixes
const { app } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-it35-')); app.setPath('userData', tmp);
const origLog = console.log; console.log = (...a) => { if (typeof a[0] === 'string' && a[0].startsWith('[DB]')) origLog(...a); };
const db = require(path.join(root, 'db.js')); console.log = origLog;
let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };

async function main() {
  assert.equal(db.dbError, null, String(db.dbError));
  const h = {}; require(path.join(root, 'ipcHandlers.js'))({ handle: (c, f) => { h[c] = f; } }, db);
  const call = (c, p) => h[c]({}, p);
  const run = (sql, ...a) => db.prepare(sql).run(...a);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  const bal = (c) => one('SELECT COALESCE((SELECT SUM(maal_amount) FROM customer_maal_account WHERE customer_id = @c),0) - COALESCE((SELECT SUM(jama_amount) FROM customer_jama_account WHERE customer_id = @c),0) b', { c }).b;
  const status = (id) => one('SELECT status s FROM invoices WHERE invoice_id = ?', id).s;
  run("INSERT INTO products (code, name, selling_price) VALUES ('P1', 'Prod 1', 100)");
  for (const c of ['C1', 'C2']) run('INSERT INTO customers (customer_id, name, reminder_enabled, reminder_days) VALUES (?, ?, 1, 15)', c, 'Cust ' + c);
  run("INSERT INTO suppliers (supplier_id, name, reminder_enabled, reminder_days) VALUES ('S1', 'Supp 1', 1, 10)");
  const invoice = async (cust, qty = 10, pay = 0) => (await call('invoices:create', { customer_id: cust, invoice_date: '2026-11-30', items: [{ product_code: 'P1', quantity: qty, selling_price: 100 }], payment_amount: pay, payment_type: 'Cash' })).invoice_id;

  // A-07 ─ the customer of an invoice changes: invoice, ledger row AND its payments move together
  const inv = await invoice('C1', 10, 400);                 // total 1000, paid 400
  assert.equal(bal('C1'), 600);
  let r = await call('invoices:update', { id: inv, customer_id: 'C2', invoice_date: '2026-11-30', items: [{ product_code: 'P1', quantity: 10, selling_price: 100 }] });
  assert.equal(r.success, true, JSON.stringify(r));
  assert.equal(one('SELECT customer_id c FROM invoices WHERE invoice_id = ?', inv).c, 'C2');
  assert.equal(one('SELECT customer_id c FROM customer_jama_account WHERE linked_invoice_id = ?', inv).c, 'C2');
  assert.equal(bal('C1'), 0); assert.equal(bal('C2'), 600); assert.equal(status(inv), 'partially_paid');
  ok('A-07: invoice moved to another customer takes its payments along — C1 balance 0, C2 balance 600, status partially paid');

  // R-02 ─ a payment may only be linked to an invoice of the same customer
  const invC1 = await invoice('C1', 5);
  const before = one('SELECT COUNT(*) c FROM customer_jama_account').c;
  r = await call('customers:txnCreate', { customer_id: 'C2', date: '2026-11-30', txn_type: 'Cash', amount: 500, remark: 'x', linked_invoice_id: invoiceOf(invC1) });
  assert.ok(r.error, 'link to another customer\'s invoice must be refused'); assert.equal(one('SELECT COUNT(*) c FROM customer_jama_account').c, before); assert.equal(status(invC1), 'awaiting_payment');
  r = await call('customers:txnCreate', { customer_id: 'C1', date: '2026-11-30', txn_type: 'Cash', amount: 500, remark: 'x', linked_invoice_id: invC1 });
  assert.ok(!r.error, JSON.stringify(r)); assert.equal(status(invC1), 'paid');
  r = await call('customers:txnCreate', { customer_id: 'C1', date: '2026-11-30', txn_type: 'Cash', amount: 5, remark: 'x', linked_invoice_id: 'E-99999' });
  assert.ok(r.error, 'link to a non-existing invoice must be refused');
  ok('R-02: a payment linked to another customer\'s (or a missing) invoice is refused; the own invoice becomes paid');
  function invoiceOf(id) { return id; }

  // R-03 ─ linked payments are not editable as manual payments; edits are scoped to the customer
  const linkedPay = one('SELECT id FROM customer_jama_account WHERE linked_invoice_id = ? ORDER BY id LIMIT 1', invC1).id;
  r = await call('customers:txnUpdate', { id: linkedPay, customer_id: 'C1', date: '2026-11-30', txn_type: 'UPI', amount: 1, remark: 'changed' });
  assert.ok(r.error && r.success !== true, JSON.stringify(r)); assert.equal(one('SELECT jama_amount a FROM customer_jama_account WHERE id = ?', linkedPay).a, 500);
  run("INSERT INTO customer_orders (order_id, customer_id, order_date) VALUES ('O-C-1', 'C1', '2026-11-30')");
  run("INSERT INTO customer_jama_account (customer_id, jama_date, jama_txn_type, jama_amount, jama_remark) VALUES ('C1','2026-11-30','Cash',200,'Order O-C-1')");
  const orderPay = one("SELECT id FROM customer_jama_account WHERE jama_remark = 'Order O-C-1'").id;
  r = await call('customers:txnUpdate', { id: orderPay, customer_id: 'C1', date: '2026-11-30', txn_type: 'Cash', amount: 1, remark: '' });
  assert.ok(r.error, 'an order advance cannot be edited as a manual payment'); assert.equal(one('SELECT jama_remark r FROM customer_jama_account WHERE id = ?', orderPay).r, 'Order O-C-1');
  run("INSERT INTO customer_jama_account (customer_id, jama_date, jama_txn_type, jama_amount, jama_remark) VALUES ('C1','2026-11-30','Cash',70,'manual')");
  const manualPay = one("SELECT id FROM customer_jama_account WHERE jama_remark = 'manual'").id;
  assert.ok((await call('customers:txnUpdate', { id: manualPay, customer_id: 'C2', date: '2026-11-30', txn_type: 'Cash', amount: 1, remark: 'x' })).error, 'wrong customer');
  r = await call('customers:txnUpdate', { id: manualPay, customer_id: 'C1', date: '2026-12-01', txn_type: 'UPI', amount: 80, remark: 'edited' });
  assert.equal(r.success, true, JSON.stringify(r)); assert.equal(one('SELECT jama_amount a FROM customer_jama_account WHERE id = ?', manualPay).a, 80);
  ok('R-03: an invoice-linked payment and an order advance cannot be edited as manual payments; a manual payment can, only by its own customer');

  // R-04 ─ bulk delete: statuses recalculated, a deleted invoice's payments go with it
  const invB = await invoice('C1', 2, 200);                 // fully paid
  assert.equal(status(invB), 'paid');
  const payB = one('SELECT id FROM customer_jama_account WHERE linked_invoice_id = ?', invB).id;
  r = await call('customers:bulkDeleteEntries', { customer_id: 'C1', maalRows: [], jamaIds: [payB] });
  assert.equal(r.success, true); assert.equal(status(invB), 'awaiting_payment', 'the payment went, so the invoice is not paid any more');
  const invD = await invoice('C1', 3, 100);
  run("INSERT INTO notifications (type, account_id, account_name, invoice_no, pending_amount, message, created_at, reminder_key) VALUES ('invoice_overdue','C1','C1',?,1,'m','2026-11-30',?)", invD, `overdue_invoice_${invD}`);
  r = await call('customers:bulkDeleteEntries', { customer_id: 'C1', maalRows: [{ ledgerId: null, invoiceId: invD, isLinkedToInvoice: true }], jamaIds: [] });
  assert.equal(r.success, true);
  assert.equal(one('SELECT COUNT(*) c FROM invoices WHERE invoice_id = ?', invD).c, 0);
  assert.equal(one('SELECT COUNT(*) c FROM customer_jama_account WHERE linked_invoice_id = ?', invD).c, 0, 'no orphan payment points at the deleted invoice');
  assert.equal(one('SELECT COUNT(*) c FROM notifications WHERE reminder_key = ?', `overdue_invoice_${invD}`).c, 0);
  ok('R-04: bulk delete recalculates the status when a payment goes, and a deleted invoice takes its payments and overdue notice with it');

  // R-06 ─ a typed ledger number may not be one a future invoice will get
  const counter = one("SELECT last_number n FROM document_sequences WHERE doc_type = 'invoice'").n;
  for (const no of [`E-${counter + 1}`, `e ${counter + 5}`, `AGS-I-${counter + 3}`]) {
    r = await call('customers:maalCreate', { customer_id: 'C1', invoice_number: no, date: '2026-11-30', amount: 10 });
    assert.match(r.error || '', /reserved|belongs/i, no);
  }
  r = await call('customers:maalCreate', { customer_id: 'C1', invoice_number: 'T-1', date: '2026-11-30', amount: 10 }); assert.ok(!r.error, JSON.stringify(r));
  r = await call('customers:maalCreate', { customer_id: 'C1', invoice_number: '123', date: '2026-11-30', amount: 10 }); assert.ok(!r.error, JSON.stringify(r));
  const old = await invoice('C2', 1); run('DELETE FROM invoice_items WHERE invoice_id = ?', old); run('DELETE FROM customer_maal_account WHERE maal_invoice_no = ?', old); run('DELETE FROM invoices WHERE invoice_id = ?', old);
  r = await call('customers:maalCreate', { customer_id: 'C2', invoice_number: old, date: '2026-11-30', amount: 10 });
  assert.ok(!r.error, 'the number of a deleted invoice is never issued again, so a manual entry may use it: ' + JSON.stringify(r));
  ok('R-06: E-<next>, "e <future>" and AGS-I-<future> are refused as manual numbers; ordinary numbers and the number of a deleted invoice are fine');

  // A-06 ─ editing a customer / supplier without the reminder fields keeps the reminders
  r = await call('customers:update', { customer_id: 'C1', name: 'Cust C1 renamed', address: 'Pune', mobile: '999' });
  assert.equal(r.success, true);
  assert.deepEqual(one("SELECT name n, address a, mobile m, reminder_enabled e, reminder_days d FROM customers WHERE customer_id = 'C1'"), { n: 'Cust C1 renamed', a: 'Pune', m: '999', e: 1, d: 15 });
  r = await call('customers:update', { customer_id: 'C1', name: 'Cust C1 renamed', address: 'Pune', mobile: '999', reminder_enabled: false, reminder_days: 0 });
  assert.deepEqual(one("SELECT reminder_enabled e, reminder_days d FROM customers WHERE customer_id = 'C1'"), { e: 0, d: 0 });
  r = await call('suppliers:update', { supplier_id: 'S1', name: 'Supp renamed', address: 'x', mobile: '1' });
  assert.equal(r.success, true); assert.deepEqual(one("SELECT reminder_enabled e, reminder_days d FROM suppliers WHERE supplier_id = 'S1'"), { e: 1, d: 10 });
  ok('A-06: renaming a customer / supplier keeps its reminders; sending the fields still changes them');

  // R-05 ─ typing the name of an existing product on an invoice (upsert) must not wipe its cost price
  await call('products:create', { code: 'SOYA-1KG', name: 'Soya', size: '1 Kg', packing_type: 'Pcs', cost_price: 50, selling_price: 80 });
  await call('products:create', { code: 'SOYA-1KG', name: 'Soya', size: '1 Kg', packing_type: 'Pcs', cost_price: 0, selling_price: 90 });
  assert.deepEqual(one("SELECT cost_price c, selling_price s FROM products WHERE code = 'SOYA-1KG'"), { c: 50, s: 90 });
  await call('products:create', { code: 'SOYA-1KG', name: 'Soya', size: '1 Kg', packing_type: 'Pcs', cost_price: 55, selling_price: 90 });
  assert.equal(one("SELECT cost_price c FROM products WHERE code = 'SOYA-1KG'").c, 55);
  ok('R-05: creating a product that already exists keeps its cost price when none is sent (0 / empty); a new cost price still replaces it');

  // R-07 ─ migration v4 helper: the notification of ANOTHER account with the same invoice number is not overwritten
  const { roundAllMoneyToWhole } = require(path.join(root, 'shared', 'wholeRupeeMigration.js'));
  run("INSERT INTO invoices (invoice_id, customer_id, invoice_date, grand_total, status) VALUES ('N-1', 'C1', '2026-11-30', 1000.4, 'awaiting_payment')");
  run("INSERT INTO customer_maal_account (customer_id, maal_date, maal_invoice_no, maal_amount) VALUES ('C1','2026-11-30','N-1',1000.4)");
  run("INSERT INTO notifications (type, account_id, account_name, invoice_no, pending_amount, message, created_at, reminder_key) VALUES ('customer','C1','C1','N-1',1000.4,'m','2026-11-30','k-a')");
  run("INSERT INTO notifications (type, account_id, account_name, invoice_no, pending_amount, message, created_at, reminder_key) VALUES ('customer','C2','C2','N-1',777,'m','2026-11-30','k-b')");
  roundAllMoneyToWhole(db);
  assert.equal(one("SELECT pending_amount a FROM notifications WHERE reminder_key = 'k-a'").a, 1000);
  assert.equal(one("SELECT pending_amount a FROM notifications WHERE reminder_key = 'k-b'").a, 777);
  ok("R-07: v4 refreshes the notification of the invoice owner only; the notification of another account with the same number keeps its amount");

  // R-08 ─ an overdue notice follows the invoice when it moves to another customer or its total changes
  for (const c of ['C3', 'C4']) run('INSERT INTO customers (customer_id, name, reminder_enabled, reminder_days) VALUES (?, ?, 1, 15)', c, 'Cust ' + c);
  const od = (await call('invoices:create', { customer_id: 'C3', invoice_date: '2026-01-01', payment_due_days: 5, items: [{ product_code: 'P1', quantity: 10, selling_price: 100 }] })).invoice_id;
  assert.equal(status(od), 'overdue');
  let n = one("SELECT account_id a, pending_amount p FROM notifications WHERE reminder_key = ?", 'overdue_invoice_' + od);
  assert.deepEqual(n, { a: 'C3', p: 1000 });
  r = await call('invoices:update', { id: od, customer_id: 'C4', invoice_date: '2026-01-01', payment_due_days: 5, items: [{ product_code: 'P1', quantity: 20, selling_price: 100 }] });
  assert.equal(r.success, true, JSON.stringify(r)); assert.equal(status(od), 'overdue');
  n = one("SELECT account_id a, account_name nm, pending_amount p FROM notifications WHERE reminder_key = ?", 'overdue_invoice_' + od);
  assert.deepEqual(n, { a: 'C4', nm: 'Cust C4', p: 2000 });
  ok('R-08: the overdue notice moves to the new customer and shows the new pending amount (not the old account / amount)');

  // E-04 ─ the screens ask for the WHOLE list ({ limit: null, search }) and page it themselves: more than one page of 25 must all come back
  for (let i = 0; i < 40; i++) {
    run('INSERT INTO customers (customer_id, name) VALUES (?, ?)', 'L' + i, 'List customer ' + String(i).padStart(2, '0'));
    run('INSERT INTO suppliers (supplier_id, name) VALUES (?, ?)', 'LS' + i, 'List supplier ' + String(i).padStart(2, '0'));
  }
  for (const [ch, tbl, like] of [['customers:getAll', 'customers', 'List customer'], ['suppliers:getAll', 'suppliers', 'List supplier']]) {
    const res = await call(ch, { limit: null, search: '' });
    const rows = Array.isArray(res) ? res : res.data;
    assert.equal(rows.length, one(`SELECT COUNT(*) c FROM ${tbl}`).c, `${ch} must return every row`);
    assert.ok(rows.length > 25);
    const found = await call(ch, { limit: null, search: like });
    assert.equal((Array.isArray(found) ? found : found.data).length, 40, `${ch} search sees all 40 matching rows`);
  }
  ok('E-04: customers / suppliers with limit:null return every row (more than one page of 25) and search sees all of them');
}

main().then(() => { console.log(`\nAll ${passed} checks passed.`); cleanup(0); }).catch((e) => { console.error('\n✖ FAILED:', (e && e.stack) || e); cleanup(1); });
function cleanup(code) { try { db.close(); } catch { /* ignore */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ } app.exit(code); }
