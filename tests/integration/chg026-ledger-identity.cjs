// Integration test for CHG-026: customer ledger rows are identified by (invoice number AND customer) / by row id,
// never by number alone. Uses the REAL db.js + ipcHandlers.js inside Electron and the real PROD pattern:
//   invoice E-37 belongs to customer A, customer B has a manual ledger row numbered "E-37" (entered before the invoice
//   existed), the number "123" is used by three customers, "5028" twice by the same customer.
//   npm run test:integration:ledger-identity
const { app } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-it26-')); app.setPath('userData', tmp);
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

  run("INSERT INTO products (code, name, selling_price) VALUES ('P1', 'Prod 1', 100)");
  for (const c of ['A', 'B', 'C']) run('INSERT INTO customers (customer_id, name) VALUES (?, ?)', c, 'Cust ' + c);

  // ── seed the PROD pattern ────────────────────────────────────────────────
  const manual = (cust, no, amt, remark = '') => run('INSERT INTO customer_maal_account (customer_id, maal_date, maal_invoice_no, maal_amount, maal_remark) VALUES (?,?,?,?,?)', cust, '2026-05-10', no, amt, remark);
  const rowId = (cust, no, nth = 0) => all('SELECT id FROM customer_maal_account WHERE customer_id = ? AND maal_invoice_no = ? ORDER BY id', cust, no)[nth].id;
  const invoiceRow = (id, cust, total) => {
    run('INSERT INTO invoices (invoice_id, customer_id, invoice_date, grand_total, status) VALUES (?,?,?,?,?)', id, cust, '2026-05-10', total, 'awaiting_payment');
    run('INSERT INTO invoice_items (invoice_id, product_code, quantity, selling_price) VALUES (?,?,?,?)', id, 'P1', 2, total / 2);
    manual(cust, id, total, '');
  };
  // B's manual rows with numbers E-37..E-41 are entered first; A's invoices with those numbers appear later (as on PROD)
  for (const no of ['E-37', 'E-38', 'E-39', 'E-40', 'E-41']) manual('B', no, 75069, 'manual, same number as A\'s invoice');
  for (const c of ['A', 'B', 'C']) manual(c, '123', 1000, 'old paper bill');
  manual('B', '5028', 500); manual('B', '5028', 600);
  for (const no of ['E-37', 'E-38', 'E-39', 'E-40', 'E-41']) invoiceRow(no, 'A', 78822);
  const ledgerSnap = (...exceptIds) => JSON.stringify(all(`SELECT * FROM customer_maal_account WHERE id NOT IN (${[0, ...exceptIds].join(',')}) ORDER BY id`));
  const itemsOf = (inv) => one('SELECT COUNT(*) c FROM invoice_items WHERE invoice_id = ?', inv).c;
  const B37 = rowId('B', 'E-37');

  // 1. the account list: B sees its own E-37 entry (it used to be hidden), A sees the invoice once
  let list = await call('invoices:getByCustomer', 'B');
  const b37 = list.find((r) => r.invoice_id === 'E-37');
  assert.ok(b37 && b37.source === 'maal_only' && b37.ledger_id === B37 && b37.grand_total === 75069, JSON.stringify(b37));
  list = await call('invoices:getByCustomer', 'A');
  assert.equal(list.filter((r) => r.invoice_id === 'E-37').length, 1);
  assert.equal(list.find((r) => r.invoice_id === 'E-37').source, 'invoice');
  ok('account list: B shows its own "E-37" entry (with its row id); A shows the invoice once');

  // 2. maalGet needs the right customer; a number identifies nothing
  assert.ok((await call('customers:maalGet', { id: B37, customer_id: 'A' })).error);
  assert.equal((await call('customers:maalGet', { id: B37, customer_id: 'B' })).amount, 75069);
  assert.ok((await call('customers:maalGet', 'E-37')).error);
  ok('maalGet: row id + customer; a number alone finds nothing');

  // 3. update B's manual E-37 row: exactly that row changes; A's invoice and A's ledger row are untouched
  const before = ledgerSnap(B37); const invBefore = JSON.stringify(one("SELECT * FROM invoices WHERE invoice_id = 'E-37'"));
  let r = await call('customers:maalUpdate', { id: B37, customer_id: 'B', date: '2026-05-11', amount: 75000, remark: 'fixed' });
  assert.equal(r.success, true, JSON.stringify(r));
  assert.equal(one('SELECT maal_amount a FROM customer_maal_account WHERE id = ?', B37).a, 75000);
  assert.equal(ledgerSnap(B37), before, 'no other ledger row changed');
  assert.equal(JSON.stringify(one("SELECT * FROM invoices WHERE invoice_id = 'E-37'")), invBefore, 'invoice E-37 untouched');
  ok('maalUpdate by row id: only B\'s entry changed; invoice E-37 and A\'s ledger row untouched');

  // 4. an invoice's own ledger row cannot be edited or deleted as a manual entry
  const A37 = rowId('A', 'E-37');
  r = await call('customers:maalUpdate', { id: A37, customer_id: 'A', date: '2026-05-11', amount: 1, remark: '' });
  assert.equal(r.success, false); assert.match(r.error, /invoice/i);
  r = await call('customers:maalDelete', { id: A37, customer_id: 'A' });
  assert.equal(r.success, false); assert.match(r.error, /invoice/i);
  assert.equal(one('SELECT maal_amount a FROM customer_maal_account WHERE id = ?', A37).a, 78822);
  ok('linked-entry protection: an invoice\'s own ledger row is refused (edit / delete the invoice instead)');

  // 5. the wrong customer cannot touch a row
  assert.ok((await call('customers:maalDelete', { id: B37, customer_id: 'A' })).error);
  assert.ok((await call('customers:maalUpdate', { id: B37, customer_id: 'A', date: '2026-05-11', amount: 1 })).error);
  assert.ok(one('SELECT 1 FROM customer_maal_account WHERE id = ?', B37));
  ok('a row of customer B cannot be changed or deleted in the name of customer A');

  // 6. shared numbers: deleting B's "123" removes exactly one row; one of B's two "5028" likewise
  const n123 = () => all("SELECT customer_id c FROM customer_maal_account WHERE maal_invoice_no = '123' ORDER BY id").map((x) => x.c);
  assert.deepEqual(n123(), ['A', 'B', 'C']);
  r = await call('customers:maalDelete', { id: rowId('B', '123'), customer_id: 'B' });
  assert.equal(r.success, true); assert.deepEqual(n123(), ['A', 'C']);
  r = await call('customers:maalDelete', { id: rowId('B', '5028', 0), customer_id: 'B' }); assert.equal(r.success, true);
  assert.deepEqual(all("SELECT maal_amount a FROM customer_maal_account WHERE maal_invoice_no = '5028'").map((x) => x.a), [600]);
  r = await call('customers:maalUpdate', { id: rowId('C', '123'), customer_id: 'C', date: '2026-06-01', amount: 2000, remark: 'c' });
  assert.equal(r.success, true);
  assert.deepEqual(all("SELECT customer_id c, maal_amount a FROM customer_maal_account WHERE maal_invoice_no = '123' ORDER BY id").map((x) => `${x.c}${x.a}`), ['A1000', 'C2000']);
  ok('shared numbers: delete / edit "123" and "5028" change exactly one row (before: every row with that number)');

  // 7. deleting B's manual E-37 row never touches invoice E-37 (the old code also deleted invoice lines by number)
  const lines = itemsOf('E-37');
  r = await call('customers:maalDelete', { id: B37, customer_id: 'B' });
  assert.equal(r.success, true); assert.equal(itemsOf('E-37'), lines, 'invoice E-37 lines survive'); assert.ok(one("SELECT 1 FROM invoices WHERE invoice_id = 'E-37'"));
  ok('deleting B\'s manual "E-37" entry leaves invoice E-37, its lines and A\'s ledger row alone');

  // 8. creating entries: a number of an existing invoice is refused (also typed "e 37" / "E -37"); an ordinary number is fine
  for (const no of ['E-37', 'e 37', 'E -37', ' E-37 ']) {
    r = await call('customers:maalCreate', { customer_id: 'B', invoice_number: no, date: '2026-06-02', amount: 10 });
    assert.match(r.error || '', /belongs to invoice E-37/, no);
  }
  r = await call('customers:maalCreate', { customer_id: 'B', invoice_number: '123', date: '2026-06-02', amount: 10 });
  assert.ok(!r.error, JSON.stringify(r)); assert.equal(n123().length, 3);
  ok('maalCreate: "E-37" in any spelling is refused with a clear message; "123" (a shared number) is allowed');

  // 9. renaming an entry to an invoice number is refused; a legacy spelling already stored (PROD has "E -37") stays editable
  r = await call('customers:maalUpdate', { id: rowId('B', '123'), customer_id: 'B', invoice_number: 'E-37', date: '2026-06-02', amount: 10 });
  assert.match(r.error || '', /belongs to invoice/);
  manual('B', 'E -37', 75069, 'Maal');   // legacy spelling: the database guard compares exact numbers, so this insert is possible
  r = await call('customers:maalUpdate', { id: rowId('B', 'E -37'), customer_id: 'B', invoice_number: 'E -37', date: '2026-06-03', amount: 75000, remark: 'Maal' });
  assert.equal(r.success, true, JSON.stringify(r));
  ok('renaming to an invoice number is refused; an unchanged legacy number ("E -37") can still be edited');

  // 10. invoices:update touches only the invoice's own ledger row (B's manual E-38 keeps its amount)
  const B38 = rowId('B', 'E-38'); const snap38 = JSON.stringify(one('SELECT * FROM customer_maal_account WHERE id = ?', B38));
  r = await call('invoices:update', { id: 'E-38', customer_id: 'A', invoice_date: '2026-06-05', items: [{ product_code: 'P1', quantity: 3, selling_price: 100 }] });
  assert.equal(r.success, true, JSON.stringify(r));
  assert.equal(one("SELECT grand_total g FROM invoices WHERE invoice_id = 'E-38'").g, 300);
  assert.equal(one('SELECT maal_amount a FROM customer_maal_account WHERE id = ?', rowId('A', 'E-38')).a, 300, 'A\'s own ledger row follows the invoice');
  assert.equal(JSON.stringify(one('SELECT * FROM customer_maal_account WHERE id = ?', B38)), snap38, 'B\'s manual E-38 row untouched');
  r = await call('invoices:update', { id: 'E-999', customer_id: 'A', invoice_date: '2026-06-05', items: [{ product_code: 'P1', quantity: 1, selling_price: 1 }] });
  assert.match(r.error || '', /not found/i);
  ok('invoices:update: A\'s own ledger row follows; B\'s manual row with the same number keeps its amount; unknown invoice refused');

  // 11. invoices:delete removes the invoice, its lines, its payments and ITS OWN ledger row only
  run("INSERT INTO customer_jama_account (customer_id, jama_date, jama_txn_type, jama_amount, jama_remark, linked_invoice_id) VALUES ('A','2026-06-01','Cash',100,'Invoice E-39','E-39')");
  r = await call('invoices:delete', 'E-39'); assert.equal(r.success, true, JSON.stringify(r));
  assert.equal(one("SELECT COUNT(*) c FROM invoices WHERE invoice_id = 'E-39'").c, 0);
  assert.equal(itemsOf('E-39'), 0);
  assert.equal(one("SELECT COUNT(*) c FROM customer_maal_account WHERE customer_id = 'A' AND maal_invoice_no = 'E-39'").c, 0);
  assert.equal(one("SELECT COUNT(*) c FROM customer_jama_account WHERE linked_invoice_id = 'E-39'").c, 0);
  assert.equal(one("SELECT maal_amount a FROM customer_maal_account WHERE customer_id = 'B' AND maal_invoice_no = 'E-39'").a, 75069, 'B\'s manual E-39 survives');
  const snapAll = ledgerSnap(); const invCount = one('SELECT COUNT(*) c FROM invoices').c;
  r = await call('invoices:delete', 'E-999'); assert.match(r.error || '', /not found/i);
  assert.equal(ledgerSnap(), snapAll); assert.equal(one('SELECT COUNT(*) c FROM invoices').c, invCount);
  ok('invoices:delete: only the invoice\'s own rows go; B\'s manual E-39 survives; an unknown invoice deletes nothing');

  // 12. bulk delete is limited to the customer in the request
  run("INSERT INTO customer_jama_account (customer_id, jama_date, jama_txn_type, jama_amount, jama_remark) VALUES ('A','2026-06-01','Cash',50,'A payment')");
  const aPay = one("SELECT id FROM customer_jama_account WHERE customer_id = 'A' AND jama_remark = 'A payment'").id;
  const B40 = rowId('B', 'E-40'); const B41 = rowId('B', 'E-41');
  r = await call('customers:bulkDeleteEntries', {
    customer_id: 'B',
    maalRows: [{ ledgerId: B40, invoiceId: 'E-40', isLinkedToInvoice: false },       // B's manual entry: goes
               { ledgerId: null, invoiceId: 'E-41', isLinkedToInvoice: true }],       // A's invoice named by B's request: must NOT go
    jamaIds: [aPay],                                                                   // A's payment named by B's request: must NOT go
  });
  assert.equal(r.success, true, JSON.stringify(r));
  assert.equal(one('SELECT COUNT(*) c FROM customer_maal_account WHERE id = ?', B40).c, 0, 'B\'s manual E-40 deleted');
  assert.equal(one('SELECT COUNT(*) c FROM customer_maal_account WHERE id = ?', B41).c, 1, 'B\'s manual E-41 kept');
  assert.equal(one("SELECT COUNT(*) c FROM invoices WHERE invoice_id = 'E-41'").c, 1, 'A\'s invoice E-41 kept');
  assert.equal(itemsOf('E-41'), 1); assert.equal(one('SELECT COUNT(*) c FROM customer_jama_account WHERE id = ?', aPay).c, 1, 'A\'s payment kept');
  assert.ok((await call('customers:bulkDeleteEntries', { maalRows: [], jamaIds: [] })).error, 'customer is required');
  ok('bulk delete: removes B\'s manual entry only; A\'s invoice, its lines and A\'s payment named in B\'s request survive');

  // 13. the daily-scan notification of B's manual row is NOT cleared when A's invoice with the same number is paid
  const B38row = rowId('B', 'E-38');
  run("INSERT INTO notifications (type, account_id, account_name, invoice_no, pending_amount, message, created_at, reminder_key) VALUES ('customer','B','Cust B','E-38',1,'m','2026-06-01', ?)", `customer:maal:${B38row}`);
  r = await call('invoices:addPayment', { invoice_id: 'E-38', customer_id: 'A', payment_amount: 300, payment_type: 'Cash', payment_date: '2026-06-06', remark: '' });
  assert.ok(!r.error, JSON.stringify(r));
  assert.equal(one("SELECT status s FROM invoices WHERE invoice_id = 'E-38'").s, 'paid');
  assert.equal(one('SELECT COUNT(*) c FROM notifications WHERE reminder_key = ?', `customer:maal:${B38row}`).c, 1, 'B\'s reminder survives');
  ok('status recalculation: paying A\'s E-38 does not delete the reminder of B\'s manual E-38 entry');

  // 14. database guard: the bad write is refused even if some future code forgets the customer filter
  assert.throws(() => manual('B', 'E-38', 1), /another customer/);
  assert.throws(() => run("UPDATE customer_maal_account SET maal_invoice_no = 'E-38' WHERE customer_id = 'C'"), /another customer/);
  assert.throws(() => run("UPDATE customer_maal_account SET customer_id = 'C' WHERE id = ?", rowId('A', 'E-38')), /another customer/);
  run('UPDATE customer_maal_account SET maal_amount = 77, maal_remark = ? WHERE id = ?', 'edit ok', B38row);   // amount / remark / date stay editable on the pre-existing clash row
  assert.equal(one('SELECT maal_amount a FROM customer_maal_account WHERE id = ?', B38row).a, 77);
  // normal flows still work: a new invoice for customer B creates its own ledger row
  r = await call('invoices:create', { customer_id: 'B', invoice_date: '2026-06-07', items: [{ product_code: 'P1', quantity: 1, selling_price: 100 }], payment_amount: 0 });
  assert.ok(!r.error && r.invoice_id, JSON.stringify(r));
  assert.equal(one('SELECT COUNT(*) c FROM customer_maal_account WHERE customer_id = ? AND maal_invoice_no = ?', 'B', r.invoice_id).c, 1);
  ok('database guard: inserting / renaming a row to another customer\'s invoice number is refused; amount edits and normal invoice creation still work');
}

main().then(() => { console.log(`\nAll ${passed} checks passed.`); app.exit(0); }).catch((e) => { console.error('\n✖ FAILED:', e && e.stack || e); app.exit(1); });
