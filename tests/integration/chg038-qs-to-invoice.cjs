// Integration test for CHG-038: "Convert Quick Sale to Invoice" — the BACKEND half (invoices:create with `source_qs_id`, AD-HOC invoice lines
// `is_temporary` + product_name / product_size / packing_type, invoices:get / invoices:update). Real db.js + ipcHandlers.js inside Electron on a
// temporary data folder.
//   npm run test:integration:qs-to-invoice
// Rules proven: the invoice is created through the normal path (E-n number, ledger row, status); THE PRICE LIST IS NEVER TOUCHED (not created,
// not changed, not revived); an ad-hoc line keeps its own name / size / packing and the quick-sale rate and survives an invoice update; a normal
// line must name an existing product (the database foreign key is gone since v7, so the handler checks); the quick sale is deleted in the same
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
  const priceList = () => JSON.stringify(all('SELECT * FROM products ORDER BY code'));
  db.prepare("INSERT INTO customers (customer_id, name, address, mobile) VALUES ('C1', 'Cust One', 'Pune', '9999999999')").run();
  await call('products:create', { code: 'RICE-1KG', name: 'Rice', size: '1 Kg', packing_type: 'Pc', cost_price: 40, selling_price: 50 });
  await call('products:create', { code: 'old-del', name: 'Old Item', size: '1 L', packing_type: 'Pc', cost_price: 7, selling_price: 70 });
  await call('products:delete', 'old-del'); assert.equal(product('old-del').is_deleted, 1);
  const qsAdhoc = (code, name, size, qty, rate) => ({ product_code: code, product_name: name, product_size: size, packing_type: 'Pc', quantity: qty, selling_price: rate, is_temporary: 1 });
  const makeQs = async (items, extra = {}) => { const r = await call('quickSales:create', { qs_date: '2026-12-01', qs_time: '10:00', items, ...extra }); assert.equal(r.success, true, JSON.stringify(r)); return r.qs_id; };
  const qsExists = (id) => !!one('SELECT 1 x FROM quick_sales WHERE qs_id = ?', id) || !!one('SELECT 1 x FROM quick_sale_items WHERE qs_id = ?', id);
  const base = { customer_id: 'C1', invoice_date: '2026-12-01', invoice_time: '11:00' };
  const adhocLine = (code, name, size, qty, rate, packing = 'Pc') => ({ product_code: code, quantity: qty, selling_price: rate, is_temporary: 1, product_name: name, product_size: size, packing_type: packing });
  const lines = (id) => all('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id', id);

  // 1 ── the normal conversion: one catalog line (sold at 55 while the Price List says 50) + hand-typed lines
  const qs1 = await makeQs([{ product_code: 'RICE-1KG', product_name: 'Rice', product_size: '1 Kg', packing_type: 'Pc', quantity: 2, selling_price: 55, is_temporary: 0 }, qsAdhoc('soap-100g', 'Soap', '100 g', 3, 30)]);
  const other = await makeQs([qsAdhoc('x', 'Other', '', 1, 10)]);
  const plBefore = priceList(); const before = seq();
  let r = await call('invoices:create', { ...base, remark: 'kept balance', items: [
    { product_code: 'RICE-1KG', quantity: 2, selling_price: 55 },
    adhocLine('soap-100g', 'Soap', '100 g', 3, 30)], source_qs_id: qs1 });
  assert.equal(r.success, true, JSON.stringify(r)); assert.equal(r.qs_deleted, true); assert.ok(!('products_created' in r), 'no product creation any more');
  assert.equal(seq(), before + 1); assert.match(r.invoice_id, /^E-\d+$/);
  const inv = one('SELECT * FROM invoices WHERE invoice_id = ?', r.invoice_id);
  assert.equal(inv.grand_total, 200); assert.equal(inv.status, 'awaiting_payment'); assert.equal(inv.customer_id, 'C1'); assert.equal(inv.remark, 'kept balance');
  assert.equal(lines(r.invoice_id).length, 2);
  assert.equal(one('SELECT maal_amount a FROM customer_maal_account WHERE maal_invoice_no = ? AND customer_id = ?', r.invoice_id, 'C1').a, 200);
  const invA = r.invoice_id;
  ok('conversion: a normal invoice (E-n, total 2×55 + 3×30 = 200, ledger row, awaiting payment) is created from the quick-sale lines');

  // 2 ── THE PRICE LIST IS UNTOUCHED
  assert.equal(priceList(), plBefore, 'the products table must be byte-identical before and after a conversion');
  assert.equal(product('soap-100g'), undefined, 'the hand-typed item is NOT added to the Price List');
  const rice = product('RICE-1KG'); assert.deepEqual([rice.selling_price, rice.cost_price, rice.name], [50, 40, 'Rice']);
  ok('the Price List is byte-identical after a conversion: no product added, the existing price stays 50 although the invoice line was sold at 55');

  // 3 ── the ad-hoc line is stored with its own data and read back that way
  const [l0, l1] = lines(invA);
  assert.deepEqual([l0.is_temporary, l0.product_name, l0.product_size, l0.packing_type], [0, '', '', ''], 'a normal line stores nothing extra');
  assert.deepEqual([l1.is_temporary, l1.product_code, l1.product_name, l1.product_size, l1.packing_type, l1.selling_price, l1.quantity], [1, 'soap-100g', 'Soap', '100 g', 'Pc', 30, 3]);
  const got = await call('invoices:get', invA);
  assert.deepEqual(got.items.map((i) => [i.product_code, i.product_name, i.size, i.packing_type, i.is_temporary, i.selling_price]),
    [['RICE-1KG', 'Rice', '1 Kg', 'Pc', 0, 55], ['soap-100g', 'Soap', '100 g', 'Pc', 1, 30]]);
  ok('invoices:get returns the ad-hoc line with the name / size / packing saved on the line, and the normal line from the Price List');

  // 4 ── the quick sale is gone, another one is untouched
  assert.equal(qsExists(qs1), false); assert.equal(qsExists(other), true);
  ok('the converted quick sale and its lines are deleted; any other quick sale is untouched');

  // 5 ── failure keeps everything (a) bad customer -> the insert fails INSIDE the transaction, (b) a normal line without a product -> refused before it
  const qs2 = await makeQs([qsAdhoc('keep-me', 'Keep Me', '', 1, 10)]);
  const s0 = seq(), invCount = one('SELECT COUNT(*) c FROM invoices').c, plNow = priceList();
  r = await call('invoices:create', { ...base, customer_id: 'NO-SUCH-CUSTOMER', source_qs_id: qs2, items: [adhocLine('keep-me', 'Keep Me', '', 1, 10)] });
  assert.ok(r.error, 'expected an error: ' + JSON.stringify(r));
  assert.equal(qsExists(qs2), true, 'the quick sale must survive a failed conversion'); assert.equal(seq(), s0, 'the number taken inside the transaction is rolled back'); assert.equal(one('SELECT COUNT(*) c FROM invoices').c, invCount);
  r = await call('invoices:create', { ...base, source_qs_id: qs2, items: [adhocLine('keep-me', 'Keep Me', '', 1, 10), { product_code: 'ghost-no-product', quantity: 1, selling_price: 5 }] });
  assert.match(r.error, /Item 2: product "ghost-no-product" is not in the Price List/);
  assert.equal(qsExists(qs2), true); assert.equal(seq(), s0); assert.equal(priceList(), plNow);
  ok('a failed save rolls everything back: the quick sale stays, no invoice, the invoice number is not consumed, the Price List is unchanged');

  // 6 ── a vanished quick sale is not an error
  r = await call('invoices:create', { ...base, source_qs_id: 'QS-99999', items: [{ product_code: 'RICE-1KG', quantity: 1, selling_price: 50 }] });
  assert.equal(r.success, true); assert.equal(r.qs_deleted, false);
  ok('a quick sale that is already gone does not stop the invoice (qs_deleted = false)');

  // 7 ── a soft-deleted product is NEVER brought back, not re-priced, not renamed: the line is ad-hoc with the quick-sale data
  const plDel = priceList();
  r = await call('invoices:create', { ...base, items: [adhocLine('old-del', 'Old Item (as sold)', '1 L', 2, 12)] });
  assert.equal(r.success, true, JSON.stringify(r));
  const od = product('old-del'); assert.deepEqual([od.is_deleted, od.name, od.selling_price, od.cost_price], [1, 'Old Item', 70, 7]); assert.equal(priceList(), plDel);
  const gd = await call('invoices:get', r.invoice_id); assert.deepEqual([gd.items[0].product_name, gd.items[0].selling_price, gd.items[0].is_temporary], ['Old Item (as sold)', 12, 1]);
  ok('a soft-deleted product stays deleted with its old name / price; the invoice line shows what was sold on the quick sale');

  // 8 ── an ad-hoc line whose code equals a LIVE Price List code: the flag wins, the join is ignored
  r = await call('invoices:create', { ...base, items: [adhocLine('RICE-1KG', 'Rice (loose, special)', 'Loose', 1, 44, 'Kg')] });
  assert.equal(r.success, true); const g8 = await call('invoices:get', r.invoice_id);
  assert.deepEqual([g8.items[0].product_name, g8.items[0].size, g8.items[0].packing_type], ['Rice (loose, special)', 'Loose', 'Kg']);
  ok('an ad-hoc line shows its own name / size / packing even when a Price List product has the same code');

  // 9 ── a NORMAL line must name an existing product (the foreign key is gone); a deleted product still counts (old invoices point at them)
  let e = await call('invoices:create', { ...base, items: [{ product_code: 'no-such-product', quantity: 1, selling_price: 5 }] });
  assert.match(e.error, /not in the Price List/);
  r = await call('invoices:create', { ...base, items: [{ product_code: 'old-del', quantity: 1, selling_price: 12 }] });
  assert.equal(r.success, true, 'a soft-deleted product is still a valid product for a normal line');
  e = await call('invoices:create', { ...base, items: [{ product_code: 'x', quantity: 1, selling_price: 5, is_temporary: 1, product_name: '   ' }] });
  assert.match(e.error, /needs a name/);
  ok('a normal line needs an existing product (deleted ones allowed); an ad-hoc line needs a name');

  // 10 ── update round trip: the ad-hoc line survives an edit, can be changed, and an unknown product is refused
  const upd = (id, items, extra = {}) => call('invoices:update', { id, customer_id: 'C1', invoice_date: '2026-12-02', invoice_time: '12:00', items, ...extra });
  r = await upd(invA, [{ product_code: 'RICE-1KG', quantity: 2, selling_price: 55 }, adhocLine('soap-100g', 'Soap', '100 g', 4, 30)]);
  assert.equal(r.success, true, JSON.stringify(r));
  let g = await call('invoices:get', invA); assert.deepEqual(g.items.map((i) => [i.product_name, i.is_temporary, i.quantity]), [['Rice', 0, 2], ['Soap', 1, 4]]); assert.equal(g.grand_total, 230);
  r = await upd(invA, [adhocLine('soap-100g', 'Soap Bar-X', '110 g', 1, 30, 'Box')]);
  g = await call('invoices:get', invA); assert.deepEqual([g.items[0].product_name, g.items[0].size, g.items[0].packing_type], ['Soap Bar-X', '110 g', 'Box']);
  e = await upd(invA, [{ product_code: 'ghost', quantity: 1, selling_price: 5 }]); assert.match(e.error, /not in the Price List/);
  g = await call('invoices:get', invA); assert.equal(g.items.length, 1, 'a refused update changes nothing');
  assert.equal(priceList().includes('Soap Bar-X'), false);
  ok('invoices:update keeps / edits ad-hoc lines, refuses an unknown product, and never touches the Price List');

  // 11 ── a plain invoice is exactly what it was
  r = await call('invoices:create', { ...base, items: [{ product_code: 'RICE-1KG', quantity: 3, selling_price: 50 }] });
  assert.equal(r.success, true); assert.equal(r.qs_deleted, false); assert.equal(one('SELECT grand_total g FROM invoices WHERE invoice_id = ?', r.invoice_id).g, 150);
  assert.equal(lines(r.invoice_id)[0].is_temporary, 0);
  ok('a plain invoice is unchanged');

  // 12 ── source_qs_id of the wrong type is ignored, never a way to delete other things
  const qs3 = await makeQs([qsAdhoc('q3', 'Q Three', '', 1, 10)]);
  for (const weird of [123, { qs_id: qs3 }, ['QS-1'], '', '   ']) {
    const x = await call('invoices:create', { ...base, source_qs_id: weird, items: [{ product_code: 'RICE-1KG', quantity: 1, selling_price: 50 }] });
    assert.equal(x.success, true); assert.equal(x.qs_deleted, false);
  }
  assert.equal(qsExists(qs3), true);
  ok('a source_qs_id that is not a plain id string deletes nothing');

  // 13 ── a hyphenated name is stored exactly as typed (trimmed, blanks collapsed) and never becomes a product
  r = await call('invoices:create', { ...base, items: [adhocLine('parle-g', '  Parle-G ', ' ', 1, 10, ' Pc '), adhocLine('brass', 'Brass Chandan Wati - Plates   L/W', 'Mix', 1, 10)] });
  assert.equal(r.success, true, JSON.stringify(r));
  const g13 = await call('invoices:get', r.invoice_id);
  assert.deepEqual(g13.items.map((i) => [i.product_name, i.size, i.packing_type]), [['Parle-G', '', 'Pc'], ['Brass Chandan Wati - Plates L/W', 'Mix', 'Pc']]);
  assert.equal(product('parle-g'), undefined); assert.equal(product('brass'), undefined);
  ok('hyphenated names are stored exactly as typed (cleaned of stray blanks only); they never become Price List products');

  // 14 ── Invoice "Add Item" with the Price List box unticked and only the Unit changed: an ad-hoc line that keeps the code of a REAL product;
  //       it keeps its own Unit, the product row is byte-identical
  const riceBefore = JSON.stringify(product('RICE-1KG'));
  r = await call('invoices:create', { ...base, items: [adhocLine('RICE-1KG', 'Rice', '1 Kg', 2, 60, 'Kg'), { product_code: 'RICE-1KG', quantity: 1, selling_price: 70 }] });
  assert.equal(r.success, true, JSON.stringify(r));
  const g14 = await call('invoices:get', r.invoice_id);
  assert.deepEqual(g14.items.map((i) => [i.product_code, i.packing_type, i.selling_price, i.is_temporary]), [['RICE-1KG', 'Kg', 60, 1], ['RICE-1KG', 'Pc', 70, 0]], 'own Unit on the ad-hoc line, the product Unit on the normal line');
  assert.equal(JSON.stringify(product('RICE-1KG')), riceBefore, 'the product row is untouched');
  ok('an ad-hoc line may keep the code of a real product (a one-off Unit): own Unit and rate stored and returned, the product is untouched');

  // 15 ── PR #1: an over-limit hand-typed name / size is REFUSED, never silently cut (a converted quick sale is deleted after the save)
  const longName = 'N'.repeat(201), longSize = 'S'.repeat(51);
  const qsLong = await makeQs([qsAdhoc('long-one', longName, '', 1, 10)]);                       // a quick sale stores whatever was typed
  const qsLong2 = await makeQs([qsAdhoc('long-two', 'Short', longSize, 1, 10)]);
  const s15 = seq(), n15 = one('SELECT COUNT(*) c FROM invoices').c, pl15 = priceList();
  e = await call('invoices:create', { ...base, source_qs_id: qsLong, items: [adhocLine('long-one', longName, '', 1, 10)] });
  assert.match(e.error, /^Item 1: the name is longer than 200 characters/);
  e = await call('invoices:create', { ...base, source_qs_id: qsLong2, items: [adhocLine('long-two', 'Short', longSize, 1, 10)] });
  assert.match(e.error, /^Item 1: the size is longer than 50 characters/);
  assert.equal(qsExists(qsLong), true); assert.equal(qsExists(qsLong2), true, 'the quick sales are still there');
  assert.equal(seq(), s15, 'no invoice number was used'); assert.equal(one('SELECT COUNT(*) c FROM invoices').c, n15); assert.equal(priceList(), pl15);
  // the same limit on update: nothing is changed
  r = await call('invoices:create', { ...base, items: [adhocLine('fits', 'N'.repeat(200), 'S'.repeat(50), 1, 10)] }); assert.equal(r.success, true, JSON.stringify(r));
  e = await upd(r.invoice_id, [adhocLine('fits', longName, '', 1, 10)]); assert.match(e.error, /Item 1: the name is longer than 200 characters/);
  g = await call('invoices:get', r.invoice_id); assert.deepEqual([g.items[0].product_name.length, g.items[0].size.length], [200, 50], 'the exact-limit text is stored whole and a refused update changes nothing');
  ok('an over-limit hand-typed name (201) / size (51) is refused on create and update — nothing is cut, the quick sale stays, no number is used, the Price List is untouched');

  console.log(`\nAll ${passed} checks passed.`);
}
main().then(() => cleanup(0)).catch((e) => { console.error('\n✖ FAILED:', (e && e.stack) || e); cleanup(1); });
function cleanup(code) { try { db.close(); } catch { /* ignore */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ } app.exit(code); }
