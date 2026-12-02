// Integration test for CHG-011: Quick Sale totals use the SAME rule as invoices (lines exact to 3 decimals,
// ONE rounding to a whole rupee, decided by the backend). Real db.js + ipcHandlers.js inside Electron.
//   npm run test:integration:quick-sales
const { app } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-it11-')); app.setPath('userData', tmp);
const origLog = console.log; console.log = (...a) => { if (typeof a[0] === 'string' && a[0].startsWith('[DB]')) origLog(...a); };
const db = require(path.join(root, 'db.js')); console.log = origLog;
const { calcInvoiceTotals } = require(path.join(root, 'shared', 'invoiceTotals.js'));
let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };

async function main() {
  assert.equal(db.dbError, null, String(db.dbError));
  const h = {}; require(path.join(root, 'ipcHandlers.js'))({ handle: (c, f) => { h[c] = f; } }, db);
  const call = (c, p) => h[c]({}, p);
  const line = (quantity, selling_price, extra = {}) => ({ product_code: null, product_name: 'Adhoc', quantity, selling_price, is_temporary: 1, ...extra });
  const create = (items, extra = {}) => call('quickSales:create', { qs_date: '2026-11-02', qs_time: '10:00', items, ...extra });
  const total = (id) => db.prepare('SELECT total FROM quick_sales WHERE qs_id = ?').get(id).total;

  // 1. the case where the OLD backend and the screen disagreed: 1.005 x 100 = 100.5 exactly
  //    (float maths gave 100.49999999999999 -> Math.round -> 100, screen showed 100.500 -> 101)
  let r = await create([line(1.005, 100)]);
  assert.equal(r.success, true, JSON.stringify(r)); assert.equal(total(r.qs_id), 101);
  assert.equal(total(r.qs_id), calcInvoiceTotals({ items: [{ quantity: 1.005, selling_price: 100 }] }).grandTotal);
  ok('1.005 x 100 = 100.500 -> stored 101 (old backend stored 100 while the screen showed 101)');

  // 2. round ONCE: three lines of 0.5 -> 1.5 -> 2
  r = await create([line(0.5, 1), line(0.5, 1), line(0.5, 1)]);
  assert.equal(total(r.qs_id), 2); ok('three 0.5 lines -> 1.5 -> total 2 (rounded once)');

  // 3. kg quantity with 3 decimals, whole rate
  r = await create([line(0.125, 10), line(2.5, 40)]);
  assert.equal(total(r.qs_id), 101); ok('0.125 x 10 + 2.5 x 40 = 101.25 -> 101');
  r = await create([line(0.375, 10)]);   // 3.75 -> 4
  assert.equal(total(r.qs_id), 4); ok('0.375 x 10 = 3.750 -> 4');
  r = await create([line(0.499, 1)]);
  assert.equal(total(r.qs_id), 0); ok('0.499 -> 0 (round down)');

  // 4. get + getAll return the stored whole total
  const got = await call('quickSales:get', r.qs_id); assert.equal(got.items.length, 1);
  const all = await call('quickSales:getAll'); assert.ok(all.every((q) => Number.isInteger(q.total)));
  ok('quickSales:get / getAll return whole-rupee totals');

  // 5. update recalculates with the same rule (and keeps the number)
  r = await create([line(1, 100)]);
  const upd = await call('quickSales:update', { qs_id: r.qs_id, qs_date: '2026-11-02', items: [line(1.005, 100), line(1, 50)] });
  assert.equal(upd.success, true, JSON.stringify(upd)); assert.equal(total(r.qs_id), 151);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM quick_sale_items WHERE qs_id=?').get(r.qs_id).c, 2);
  ok('update: 100.5 + 50 = 150.5 -> 151, items replaced');

  // 6. catalog line (with product code) and ad-hoc line both accepted
  db.prepare("INSERT OR IGNORE INTO products (code,name,selling_price,is_deleted) VALUES ('p-x','Px',60,0)").run();
  r = await create([line(2, 60, { product_code: 'p-x', is_temporary: 0 }), line(1, 15)]);
  assert.equal(total(r.qs_id), 135); ok('catalog line + ad-hoc line (no product code) both accepted');

  // 7. numeric strings like an older renderer would send
  r = await create([line('2.500', '40.000')]); assert.equal(total(r.qs_id), 100); ok('numeric strings "2.500" x "40.000" -> 100');

  // 8. invalid payloads are rejected, nothing created, number not consumed
  const seq = () => db.prepare("SELECT last_number n FROM document_sequences WHERE doc_type='quick_sale'").get().n;
  const before = seq(), cnt = db.prepare('SELECT COUNT(*) c FROM quick_sales').get().c;
  for (const bad of [[line('abc', 5)], [line(0, 5)], [line(-1, 5)], [line(1, -5)], [line(1, '')], [line(1, NaN)], []]) {
    const e = await create(bad); assert.ok(e.error, 'expected an error for ' + JSON.stringify(bad));
  }
  const eu = await call('quickSales:update', { qs_id: r.qs_id, qs_date: '2026-11-02', items: [line('x', 5)] }); assert.ok(eu.error);
  assert.equal(seq(), before); assert.equal(db.prepare('SELECT COUNT(*) c FROM quick_sales').get().c, cnt);
  assert.equal(total(r.qs_id), 100);
  ok('bad/zero/negative quantity or rate, empty basket: rejected with a message; nothing created or changed; number not consumed');

  // 9. big basket stays exact
  r = await create(Array.from({ length: 1000 }, () => line(3, 7))); assert.equal(total(r.qs_id), 21000); ok('1000 lines stay exact');

  // 10. payload total is ignored (backend decides)
  r = await create([line(1, 99)], { total: 12345, grand_total: 12345 }); assert.equal(total(r.qs_id), 99); ok('a total sent by the client is ignored');

  // 11. optional customer name / mobile / address (2.8.0, DB migration v7)
  const cust = (id) => db.prepare('SELECT customer_name n, customer_mobile m, customer_address a FROM quick_sales WHERE qs_id = ?').get(id);
  r = await create([line(1, 10)]);
  assert.deepEqual(cust(r.qs_id), { n: '', m: '', a: '' }); ok('a quick sale without customer details stores empty strings (nothing required)');

  r = await create([line(1, 10)], { customer_name: '  Ram   Lal \n', customer_mobile: ' 98765 43210 ', customer_address: '  Shop 4,\nMain Road  ' });
  assert.equal(r.success, true, JSON.stringify(r));
  assert.deepEqual(cust(r.qs_id), { n: 'Ram Lal', m: '98765 43210', a: 'Shop 4, Main Road' });
  ok('create: name / mobile / address are saved, trimmed, blanks collapsed, control characters removed');
  const withId = r.qs_id;
  const got11 = await call('quickSales:get', withId);
  assert.equal(got11.customer_name, 'Ram Lal'); assert.equal(got11.customer_mobile, '98765 43210'); assert.equal(got11.customer_address, 'Shop 4, Main Road');
  const listed = (await call('quickSales:getAll')).find((q) => q.qs_id === withId);
  assert.equal(listed.customer_name, 'Ram Lal'); assert.equal(listed.customer_mobile, '98765 43210');
  ok('get and getAll return the three fields');

  r = await call('quickSales:update', { qs_id: withId, qs_date: '2026-11-02', items: [line(2, 10)], customer_name: 'Sita', customer_mobile: '', customer_address: 'New road' });
  assert.equal(r.success, true); assert.deepEqual(cust(withId), { n: 'Sita', m: '', a: 'New road' });
  ok('update: changes the fields; sending "" clears one');

  r = await call('quickSales:update', { qs_id: withId, qs_date: '2026-11-02', items: [line(3, 10)] });
  assert.equal(r.success, true); assert.deepEqual(cust(withId), { n: 'Sita', m: '', a: 'New road' }); assert.equal(total(withId), 30);
  ok('update that does not send the fields (older caller) keeps the stored ones');

  r = await create([line(1, 10)], { customer_name: 'N'.repeat(500), customer_mobile: '9'.repeat(60), customer_address: 'A'.repeat(900) });
  const long = cust(r.qs_id); assert.equal(long.n.length, 100); assert.equal(long.m.length, 20); assert.equal(long.a.length, 300);
  ok('over-long values are cut to 100 / 20 / 300 characters by the backend');

  r = await create([line(1, 10)], { customer_name: { x: 1 }, customer_mobile: 12345, customer_address: null });
  assert.deepEqual(cust(r.qs_id), { n: '', m: '', a: '' }); ok('non-text values are ignored (stored as empty)');

  r = await create([line(1, 10)], { customer_name: "Robert'); DROP TABLE quick_sales;--" });
  assert.equal(cust(r.qs_id).n, "Robert'); DROP TABLE quick_sales;--"); assert.ok(db.prepare('SELECT COUNT(*) c FROM quick_sales').get().c > 0);
  ok('SQL-looking text is stored as plain text (parameters, no injection)');

  console.log(`\nAll ${passed} checks passed.`);
}
main().then(() => cleanup(0)).catch((e) => { console.error('\n✖ FAILED:', (e && e.stack) || e); cleanup(1); });
function cleanup(code) { try { db.close(); } catch { /* ignore */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ } app.exit(code); }
