// Integration test for CHG-027: RATES may carry up to 2 decimals (4.5, 12.25) and are stored / returned exactly by the
// backend for products, invoices, quick sales and orders; a third decimal or a negative rate is refused; the invoice
// total is still ONE rounding to whole rupees. Real db.js + ipcHandlers.js inside Electron.
//   npm run test:integration:decimal-rates
const { app } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-it27-')); app.setPath('userData', tmp);
const origLog = console.log; console.log = (...a) => { if (typeof a[0] === 'string' && a[0].startsWith('[DB]')) origLog(...a); };
const db = require(path.join(root, 'db.js')); console.log = origLog;
let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };

async function main() {
  assert.equal(db.dbError, null, String(db.dbError));
  const h = {}; require(path.join(root, 'ipcHandlers.js'))({ handle: (c, f) => { h[c] = f; } }, db);
  const call = (c, p) => h[c]({}, p);
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  const count = (sql, ...a) => one(sql, ...a).c;
  const seq = (t) => one('SELECT last_number n FROM document_sequences WHERE doc_type = ?', t).n;
  db.prepare("INSERT INTO customers (customer_id, name) VALUES ('RC', 'Rate Cust')").run();
  db.prepare("INSERT INTO suppliers (supplier_id, name) VALUES ('RS', 'Rate Supp')").run();

  // 1. products: prices are rates
  let r = await call('products:create', { code: 'R1', name: 'Piramid', size: '', packing_type: 'Pcs', cost_price: 0, selling_price: 4.5 });
  assert.ok(!r.error, JSON.stringify(r));
  assert.deepEqual(one("SELECT cost_price c, selling_price s FROM products WHERE code = 'R1'"), { c: 0, s: 4.5 });
  r = await call('products:create', { code: 'R2', name: 'Kadi', size: '', packing_type: 'Pcs', cost_price: 1.25, selling_price: 2.5 });
  assert.ok(!r.error); assert.deepEqual(one("SELECT cost_price c, selling_price s FROM products WHERE code = 'R2'"), { c: 1.25, s: 2.5 });
  r = await call('products:create', { code: 'R3', name: 'Bad', size: '', packing_type: 'Pcs', cost_price: '', selling_price: 4.555 });
  assert.match(r.error || '', /Selling price can have at most 2 decimals/); assert.equal(count("SELECT COUNT(*) c FROM products WHERE code = 'R3'"), 0);
  r = await call('products:create', { code: 'R3', name: 'Bad', size: '', packing_type: 'Pcs', cost_price: -1, selling_price: 5 });
  assert.match(r.error || '', /Cost price cannot be negative/);
  r = await call('products:update', { code: 'R1', name: 'Piramid', size: '', packing_type: 'Pcs', cost_price: 0, selling_price: 5.25 });
  assert.ok(!r.error); assert.equal(one("SELECT selling_price s FROM products WHERE code = 'R1'").s, 5.25);
  r = await call('products:update', { code: 'R1', name: 'Piramid', size: '', packing_type: 'Pcs', cost_price: 0, selling_price: 5.255 });
  assert.match(r.error || '', /at most 2 decimals/); assert.equal(one("SELECT selling_price s FROM products WHERE code = 'R1'").s, 5.25);
  ok('products: 4.5 / 1.25 / 5.25 saved exactly; 4.555 and a negative price refused (nothing saved / changed)');

  // 2. invoices: exact rate stored, total rounded ONCE
  const inv = (items, extra = {}) => call('invoices:create', { customer_id: 'RC', invoice_date: '2026-11-30', items, payment_amount: 0, ...extra });
  r = await inv([{ product_code: 'R1', quantity: 100, selling_price: 4.5 }]);
  assert.ok(!r.error && r.invoice_id, JSON.stringify(r));
  const id1 = r.invoice_id;
  assert.equal(one('SELECT grand_total g FROM invoices WHERE invoice_id = ?', id1).g, 450);
  assert.equal(one('SELECT selling_price s FROM invoice_items WHERE invoice_id = ?', id1).s, 4.5);
  assert.equal((await call('invoices:get', id1)).items[0].selling_price, 4.5);
  r = await inv([{ product_code: 'R1', quantity: 3, selling_price: 0.5 }, { product_code: 'R1', quantity: 3, selling_price: 0.5 }, { product_code: 'R1', quantity: 3, selling_price: 0.5 }]);
  assert.equal(one('SELECT grand_total g FROM invoices WHERE invoice_id = ?', r.invoice_id).g, 5, '3 x 0.50 three times = 4.50 -> one rounding -> 5');
  const before = seq('invoice'), cnt = count('SELECT COUNT(*) c FROM invoices');
  r = await inv([{ product_code: 'R1', quantity: 1, selling_price: 4.555 }]);
  assert.match(r.error || '', /Item 1: rate can have at most 2 decimals/);
  assert.equal(count('SELECT COUNT(*) c FROM invoices'), cnt); assert.equal(seq('invoice'), before, 'a refused invoice does not use a number');
  ok('invoice: rate 4.50 x 100 = 450 stored as 4.5; three lines of 4.50 round ONCE to 5; a 3-decimal rate is refused and uses no number');

  // 3. an OLD invoice that already carries a decimal rate can be edited (the rate is kept exactly)
  db.prepare("INSERT INTO invoices (invoice_id, customer_id, invoice_date, grand_total, status) VALUES ('OLD-1','RC','2026-05-10',450,'awaiting_payment')").run();
  db.prepare("INSERT INTO invoice_items (invoice_id, product_code, quantity, selling_price) VALUES ('OLD-1','R1',100,4.5)").run();
  db.prepare("INSERT INTO customer_maal_account (customer_id, maal_date, maal_invoice_no, maal_amount) VALUES ('RC','2026-05-10','OLD-1',450)").run();
  r = await call('invoices:update', { id: 'OLD-1', customer_id: 'RC', invoice_date: '2026-05-10', items: [{ product_code: 'R1', quantity: 200, selling_price: 4.5 }] });
  assert.equal(r.success, true, JSON.stringify(r));
  assert.equal(one("SELECT grand_total g FROM invoices WHERE invoice_id = 'OLD-1'").g, 900);
  assert.equal(one("SELECT selling_price s FROM invoice_items WHERE invoice_id = 'OLD-1'").s, 4.5);
  assert.equal(one("SELECT maal_amount a FROM customer_maal_account WHERE maal_invoice_no = 'OLD-1'").a, 900);
  r = await call('invoices:update', { id: 'OLD-1', customer_id: 'RC', invoice_date: '2026-05-10', items: [{ product_code: 'R1', quantity: 200, selling_price: 12.25 }] });
  assert.equal(one("SELECT selling_price s FROM invoice_items WHERE invoice_id = 'OLD-1'").s, 12.25);
  ok('an old invoice with rate 4.50 can be edited: rate kept exactly, total and ledger follow; a new rate 12.25 is stored');

  // 4. quick sales
  const qsLine = (quantity, selling_price) => ({ product_code: null, product_name: 'Adhoc', quantity, selling_price, is_temporary: 1 });
  r = await call('quickSales:create', { qs_date: '2026-11-30', qs_time: '10:00', items: [qsLine(300, 4.5)] });
  assert.ok(!r.error, JSON.stringify(r));
  assert.equal(one('SELECT total t FROM quick_sales WHERE qs_id = ?', r.qs_id).t, 1350);
  assert.equal(one('SELECT selling_price s FROM quick_sale_items WHERE qs_id = ?', r.qs_id).s, 4.5);
  const r2 = await call('quickSales:update', { qs_id: r.qs_id, qs_date: '2026-11-30', items: [qsLine(140, 3.5)] });
  assert.ok(!r2.error, JSON.stringify(r2)); assert.equal(one('SELECT total t FROM quick_sales WHERE qs_id = ?', r.qs_id).t, 490);
  const qsSeq = seq('quick_sale');
  assert.match((await call('quickSales:create', { qs_date: '2026-11-30', qs_time: '10:00', items: [qsLine(1, 3.505)] })).error || '', /at most 2 decimals/);
  assert.equal(seq('quick_sale'), qsSeq);
  ok('quick sale: 300 x 4.50 = 1,350 and 140 x 3.50 = 490 stored with exact rates; a 3-decimal rate is refused');

  // 5. orders (customer + supplier): rate optional, up to 2 decimals
  for (const [prefix, party, key, items] of [['cusOrders', { customer_id: 'RC' }, 'selling_price', 'customer_order_items'], ['supOrders', { supplier_id: 'RS' }, 'cost_price', 'supplier_order_items']]) {
    const line = (quantity, rate) => ({ product_code: null, product_name: 'Adhoc', quantity, [key]: rate, is_temporary: 1 });
    const create = (its) => call(`${prefix}:create`, { ...party, order_date: '2026-11-30', items: its });
    r = await create([line(10, 4.5), line(2, 12.25), line(1, ''), line(3, 7)]);
    assert.equal(r.success, true, JSON.stringify(r));
    assert.deepEqual(db.prepare(`SELECT ${key} v FROM ${items} WHERE order_id = ? ORDER BY id`).all(r.order_id).map((x) => x.v), [4.5, 12.25, null, 7]);
    const orderSeq = seq(prefix === 'cusOrders' ? 'customer_order' : 'supplier_order');
    r = await create([line(1, 4.555)]); assert.match(r.error || '', /rate can have at most 2 decimals/);
    r = await create([line(1, -2)]); assert.ok(r.error);
    assert.equal(seq(prefix === 'cusOrders' ? 'customer_order' : 'supplier_order'), orderSeq);
    ok(`${prefix}: rates 4.50 / 12.25 / 7 saved exactly, an empty rate stays empty, 4.555 and negative refused`);
  }
}

main().then(() => { console.log(`\nAll ${passed} checks passed.`); app.exit(0); }).catch((e) => { console.error('\n✖ FAILED:', e && e.stack || e); app.exit(1); });
