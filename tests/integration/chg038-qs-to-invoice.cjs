// Integration test for CHG-038: "Convert Quick Sale to Invoice" — the BACKEND half (invoices:create with `source_qs_id` and per-line
// `new_product`). Real db.js + ipcHandlers.js inside Electron on a temporary data folder.
//   npm run test:integration:qs-to-invoice
// Rules proven: the invoice is created through the normal path (E-n number, ledger row, status); hand-typed products are created
// with the line's rate; an EXISTING product (name / size / price / cost) is never changed; the quick sale is deleted in the same
// transaction (and survives any failure); a vanished quick sale is not an error; a plain invoice behaves exactly as before.
const { app } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-it38-')); app.setPath('userData', tmp);
const origLog = console.log; console.log = (...a) => { if (typeof a[0] === 'string' && a[0].startsWith('[DB]')) origLog(...a); };
const db = require(path.join(root, 'db.js')); console.log = origLog;
let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };

async function main() {
  assert.equal(db.dbError, null, String(db.dbError));
  const h = {}; require(path.join(root, 'ipcHandlers.js'))({ handle: (c, f) => { h[c] = f; } }, db);
  const call = (c, p) => h[c]({}, p);
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const seq = () => one("SELECT last_number n FROM document_sequences WHERE doc_type = 'invoice'").n;
  const product = (code) => one('SELECT * FROM products WHERE code = ?', code);
  db.prepare("INSERT INTO customers (customer_id, name, address, mobile) VALUES ('C1', 'Cust One', 'Pune', '9999999999')").run();
  await call('products:create', { code: 'RICE-1KG', name: 'Rice', size: '1 Kg', packing_type: 'Pc', cost_price: 40, selling_price: 50 });
  const adhoc = (code, name, size, qty, rate) => ({ product_code: code, product_name: name, product_size: size, packing_type: 'Pc', quantity: qty, selling_price: rate, is_temporary: 1 });
  const makeQs = async (items, extra = {}) => { const r = await call('quickSales:create', { qs_date: '2026-12-01', qs_time: '10:00', items, ...extra }); assert.equal(r.success, true, JSON.stringify(r)); return r.qs_id; };
  const qsExists = (id) => !!one('SELECT 1 x FROM quick_sales WHERE qs_id = ?', id) || !!one('SELECT 1 x FROM quick_sale_items WHERE qs_id = ?', id);
  const base = { customer_id: 'C1', invoice_date: '2026-12-01', invoice_time: '11:00' };

  // 1 ── the normal conversion: one catalog line (sold at 55 while the Price List says 50) + one hand-typed line
  const qs1 = await makeQs([{ product_code: 'RICE-1KG', product_name: 'Rice', product_size: '1 Kg', packing_type: 'Pc', quantity: 2, selling_price: 55, is_temporary: 0 }, adhoc('soap-100g', 'Soap', '100 g', 3, 30)]);
  const other = await makeQs([adhoc('x', 'Other', '', 1, 10)]);
  const before = seq();
  let r = await call('invoices:create', { ...base, remark: 'kept balance', items: [
    { product_code: 'RICE-1KG', quantity: 2, selling_price: 55 },
    { product_code: 'soap-100g', quantity: 3, selling_price: 30, new_product: { name: 'Soap', size: '100 g', packing_type: 'Pc' } }], source_qs_id: qs1 });
  assert.equal(r.success, true, JSON.stringify(r)); assert.equal(r.qs_deleted, true); assert.equal(r.products_created, 1);
  assert.equal(seq(), before + 1); assert.match(r.invoice_id, /^E-\d+$/);
  const inv = one('SELECT * FROM invoices WHERE invoice_id = ?', r.invoice_id);
  assert.equal(inv.grand_total, 200); assert.equal(inv.status, 'awaiting_payment'); assert.equal(inv.customer_id, 'C1'); assert.equal(inv.remark, 'kept balance');
  assert.equal(all('SELECT * FROM invoice_items WHERE invoice_id = ?', r.invoice_id).length, 2);
  const maal = one('SELECT * FROM customer_maal_account WHERE maal_invoice_no = ? AND customer_id = ?', r.invoice_id, 'C1');
  assert.equal(maal.maal_amount, 200);
  ok('conversion: a normal invoice (E-n, total 2×55 + 3×30 = 200, ledger row, awaiting payment) is created from the quick-sale lines');

  // 2 ── the hand-typed product is now in the Price List with the quick-sale rate; the existing one was NOT touched
  assert.deepEqual({ ...product('soap-100g') }, { ...product('soap-100g'), name: 'Soap', size: '100 g', packing_type: 'Pc', cost_price: 0, selling_price: 30, is_deleted: 0 });
  assert.ok((await call('products:getAll')).some((p) => p.code === 'soap-100g'), 'visible in the Price List');
  const rice = product('RICE-1KG'); assert.equal(rice.selling_price, 50); assert.equal(rice.cost_price, 40); assert.equal(rice.name, 'Rice');
  ok('the hand-typed item is added to the Price List (rate 30, cost 0); the existing product keeps its price 50 although the invoice line was sold at 55');

  // 3 ── the quick sale is gone, another one is untouched
  assert.equal(qsExists(qs1), false); assert.equal(qsExists(other), true);
  ok('the converted quick sale and its lines are deleted; any other quick sale is untouched');

  // 4 ── any failure keeps everything: the quick sale stays, no product is created, the invoice number is not used
  const qs2 = await makeQs([adhoc('keep-me', 'Keep Me', '', 1, 10)]);
  const s0 = seq(), invCount = one('SELECT COUNT(*) c FROM invoices').c;
  r = await call('invoices:create', { ...base, source_qs_id: qs2, items: [
    { product_code: 'brand-new', quantity: 1, selling_price: 5, new_product: { name: 'Brand New', size: '', packing_type: 'Pc' } },
    { product_code: 'ghost-no-product', quantity: 1, selling_price: 5 }] });   // the second line has no product and no new_product -> foreign key fails
  assert.ok(r.error, 'expected an error: ' + JSON.stringify(r));
  assert.equal(qsExists(qs2), true, 'the quick sale must survive a failed conversion'); assert.equal(product('brand-new'), undefined, 'the product created in the same transaction is rolled back');
  assert.equal(seq(), s0); assert.equal(one('SELECT COUNT(*) c FROM invoices').c, invCount);
  ok('a failed save rolls everything back: the quick sale stays, no product is created, the invoice number is not consumed');

  // 5 ── a quick sale that no longer exists is not an error
  r = await call('invoices:create', { ...base, source_qs_id: 'QS-99999', items: [{ product_code: 'RICE-1KG', quantity: 1, selling_price: 50 }] });
  assert.equal(r.success, true); assert.equal(r.qs_deleted, false);
  ok('a quick sale that is already gone does not stop the invoice (qs_deleted = false)');

  // 6 ── an existing product is never overwritten, even if the line brings other data for the same code
  r = await call('invoices:create', { ...base, items: [{ product_code: 'RICE-1KG', quantity: 1, selling_price: 99, new_product: { name: 'WRONG NAME', size: '9 Kg', packing_type: 'Box' } }] });
  assert.equal(r.success, true); assert.equal(r.products_created, 0);
  const rice2 = product('RICE-1KG'); assert.deepEqual([rice2.name, rice2.size, rice2.packing_type, rice2.selling_price, rice2.cost_price], ['Rice', '1 Kg', 'Pc', 50, 40]);
  ok('new_product for a code that already exists changes nothing (name, size, packing, price and cost stay)');

  // 7 ── a soft-deleted product is brought back, but not re-priced or renamed
  await call('products:create', { code: 'old-del', name: 'Old Item', size: '1 L', packing_type: 'Pc', cost_price: 7, selling_price: 70 });
  await call('products:delete', 'old-del'); assert.equal(product('old-del').is_deleted, 1);
  r = await call('invoices:create', { ...base, items: [{ product_code: 'old-del', quantity: 1, selling_price: 12, new_product: { name: 'Another', size: '', packing_type: 'Pc' } }] });
  assert.equal(r.success, true, JSON.stringify(r));
  const od = product('old-del'); assert.deepEqual([od.is_deleted, od.name, od.selling_price, od.cost_price], [0, 'Old Item', 70, 7]);
  ok('a soft-deleted product is un-deleted but keeps its old name and price');

  // 8 ── invalid new_product is refused before anything happens
  const s1 = seq();
  for (const bad of [{ name: '' }, { name: '   ' }, { size: '1 Kg' }, 'text', 5, { name: 123 }]) {
    const e = await call('invoices:create', { ...base, items: [{ product_code: 'zz-1', quantity: 1, selling_price: 5, new_product: bad }] });
    assert.ok(e.error, 'expected an error for ' + JSON.stringify(bad));
  }
  assert.equal(seq(), s1); assert.equal(product('zz-1'), undefined);
  ok('a new_product without a name (or not an object) is refused; nothing is created, no number is used');

  // 9 ── a plain invoice (none of the new fields) is exactly what it was
  r = await call('invoices:create', { ...base, items: [{ product_code: 'RICE-1KG', quantity: 3, selling_price: 50 }] });
  assert.equal(r.success, true); assert.equal(r.qs_deleted, false); assert.equal(r.products_created, 0); assert.equal(one('SELECT grand_total g FROM invoices WHERE invoice_id = ?', r.invoice_id).g, 150);
  const e2 = await call('invoices:create', { ...base, items: [{ product_code: 'no-such-product', quantity: 1, selling_price: 5 }] });
  assert.ok(e2.error, 'without new_product an unknown product still fails (foreign key)');
  ok('a plain invoice is unchanged; an unknown product WITHOUT new_product still fails exactly as before');

  // 10 ── source_qs_id of the wrong type is ignored, never a way to delete other things
  const qs3 = await makeQs([adhoc('q3', 'Q Three', '', 1, 10)]);
  for (const weird of [123, { qs_id: qs3 }, ['QS-1'], '', '   ']) {
    const x = await call('invoices:create', { ...base, source_qs_id: weird, items: [{ product_code: 'RICE-1KG', quantity: 1, selling_price: 50 }] });
    assert.equal(x.success, true); assert.equal(x.qs_deleted, false);
  }
  assert.equal(qsExists(qs3), true);
  ok('a source_qs_id that is not a plain id string deletes nothing');

  // 11 ── a hyphenated name is stored exactly as given (and trimmed), never renamed
  r = await call('invoices:create', { ...base, items: [{ product_code: 'parle-g', quantity: 1, selling_price: 10, new_product: { name: '  Parle-G ', size: ' ', packing_type: ' Pc ' } }] });
  assert.equal(r.success, true, JSON.stringify(r));
  const pg = product('parle-g'); assert.deepEqual([pg.name, pg.size, pg.packing_type], ['Parle-G', '', 'Pc']);
  ok('a hyphenated product name ("Parle-G") is stored exactly as given, trimmed — nothing renames it');

  console.log(`\nAll ${passed} checks passed.`);
}
main().then(() => cleanup(0)).catch((e) => { console.error('\n✖ FAILED:', (e && e.stack) || e); cleanup(1); });
function cleanup(code) { try { db.close(); } catch { /* ignore */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ } app.exit(code); }
