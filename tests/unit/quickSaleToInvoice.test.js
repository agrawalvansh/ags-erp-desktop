// "Convert Quick Sale to Invoice" (2.8.0): the pure helper (line mapping + which lines are ad-hoc: the Price List is never touched) and source
// guards for the two pages. The backend half is tests/integration/chg038-qs-to-invoice.cjs; the real screens are tests/integration/quick-sale-to-invoice-ui.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-qs2inv-'));
const entry = path.join(tmp, 'entry.js');
fs.writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/utils/quickSaleToInvoice.js').replace(/\\/g, '/'))};`);
esbuild.buildSync({ entryPoints: [entry], outfile: path.join(tmp, 'bundle.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'error' });
const { quickSaleLinesToInvoiceItems, resolveLinesForSave, isAdhocLine, marathiKey } = require(path.join(tmp, 'bundle.cjs'));
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8').replace(/\r\n/g, '\n');

const qs = {
  qs_id: 'QS-7', qs_date: '2026-12-01', remark: 'x', customer_name: 'Ram Lal', customer_mobile: '9999999999', customer_address: 'Pune',
  items: [
    { id: 1, product_code: 'rice-1kg', product_name: 'rice', product_size: '1 Kg', packing_type: 'Pc', quantity: 2.5, selling_price: 55, is_temporary: 0, resolved_name: 'Rice' },
    { id: 2, product_code: 'soap-bar-100g', product_name: 'soap-bar', product_size: '100 g', packing_type: 'Pc', quantity: 3, selling_price: 30, is_temporary: 1 },
    { id: 3, product_code: null, product_name: '', resolved_name: 'Named By Join', product_size: '', resolved_size: '5 L', packing_type: '', resolved_packing_type: 'Box', quantity: 1, selling_price: 99.5, is_temporary: 0 },
  ],
};

test('quick-sale lines become invoice lines: names, size, packing, 3-decimal quantity / rate, exact amount — and NO customer data', () => {
  const out = quickSaleLinesToInvoiceItems(qs);
  assert.equal(out.length, 3);
  assert.deepEqual(out[0], { code: 'rice-1kg', product_code: 'rice-1kg', productName: 'Rice', size: '1 Kg', quantity: '2.500', packingType: 'Pc', sellingPrice: '55.000', amount: '137.500', fromQs: true, qsTemporary: false });
  assert.equal(out[1].productName, 'Soap-bar', 'a typed name keeps its hyphen (only the first letter of a word is capitalised)'); assert.equal(out[1].quantity, '3.000'); assert.equal(out[1].amount, '90.000');
  assert.deepEqual([out[2].code, out[2].productName, out[2].size, out[2].packingType, out[2].sellingPrice], [null, 'Named By Join', '5 L', 'Box', '99.500']);
  for (const line of out) assert.ok(!Object.keys(line).some((k) => /customer|buyer|mobile|address/i.test(k)), 'no customer field on a line');
  assert.deepEqual(quickSaleLinesToInvoiceItems(null), []); assert.deepEqual(quickSaleLinesToInvoiceItems({}), []);
});

test('B2: a typed name with hyphens is never renamed; only a name that IS a code (legacy Price List style) is prettified', () => {
  const [typed, legacy, fromCode] = quickSaleLinesToInvoiceItems({ items: [
    { product_code: 'brass-chandan-wati---plates-l-w-mix', product_name: 'Brass Chandan Wati - Plates L/W', product_size: 'Mix', packing_type: 'Pc', quantity: 1, selling_price: 10, is_temporary: 0 },
    { product_code: 'miniraj-at-500-gms', product_name: '', resolved_name: 'miniraj-at-500-gms', product_size: '', packing_type: 'Pc', quantity: 1, selling_price: 10, is_temporary: 0 },
    { product_code: 'thos-pindi-150-gms', product_name: '', product_size: '', packing_type: 'Pc', quantity: 1, selling_price: 10, is_temporary: 0 }] });
  assert.equal(typed.productName, 'Brass Chandan Wati - Plates L/W');
  assert.equal(legacy.productName, 'Miniraj At 500 Gms'); assert.equal(fromCode.productName, 'Thos Pindi 150 Gms');
});

const catalog = [
  { code: 'rice-1kg', name: 'Rice', size: '1 Kg', packing_type: 'Pc', selling_price: 50 },
  { code: 'Oil-1-L.', name: 'Oil', size: '1 L', packing_type: 'Pc', selling_price: 140 },
];
const invLine = (o) => ({ code: null, productName: '', size: '', quantity: '1.000', packingType: 'Pc', sellingPrice: '10.000', ...o });

test('resolveLinesForSave: a plain invoice line (no fromQs / isTemporary) is sent exactly as before — nothing ad-hoc is ever invented for it', () => {
  const [l] = resolveLinesForSave([invLine({ code: 'not-in-the-price-list', productName: 'Old deleted product', sellingPrice: '12.000' })], catalog);
  assert.deepEqual(l, { product_code: 'not-in-the-price-list', quantity: 1, selling_price: 12 });
});

test('resolveLinesForSave: a copied line whose code is in the Price List is a NORMAL line at the quick-sale rate (the Price List rate is not used and not changed)', () => {
  const [l] = resolveLinesForSave([invLine({ fromQs: true, code: 'rice-1kg', productName: 'Rice', size: '1 Kg', quantity: '2.500', sellingPrice: '55.000' })], catalog);
  assert.deepEqual(l, { product_code: 'rice-1kg', quantity: 2.5, selling_price: 55 });
});

test('resolveLinesForSave: a copied line that is NOT in the Price List is AD-HOC — own name / size / packing, never matched by name, never a product', () => {
  const lines = resolveLinesForSave([
    invLine({ fromQs: true, code: 'soap-bar-100g', productName: ' Soap Bar ', size: ' 100 g ', packingType: 'Box', sellingPrice: '30.000', quantity: '3.000' }),
    invLine({ fromQs: true, code: null, productName: 'Soap Bar', size: '100 g', packingType: '' }),
    // same name + size as a Price List product, but another code: still ad-hoc (the old fuzzy name match is gone)
    invLine({ fromQs: true, code: 'rice-1-kg-typed', productName: 'Rice', size: '1 Kg', sellingPrice: '77.000' })], catalog);
  assert.deepEqual(lines[0], { product_code: 'soap-bar-100g', quantity: 3, selling_price: 30, is_temporary: 1, product_name: 'Soap Bar', product_size: '100 g', packing_type: 'Box' });
  assert.equal(lines[1].product_code, 'soap-bar-100-g'); assert.equal(lines[1].packing_type, 'Pc'); assert.equal(lines[1].is_temporary, 1);
  assert.deepEqual([lines[2].product_code, lines[2].is_temporary, lines[2].selling_price], ['rice-1-kg-typed', 1, 77]);
  for (const l of lines) assert.ok(!('new_product' in l), 'no new_product any more — a conversion cannot create or revive a product');
});

test('a product that was DELETED from the Price List (not in the active list) is ad-hoc too — it is never brought back', () => {
  const [l] = resolveLinesForSave([invLine({ fromQs: true, code: 'old-deleted-1kg', productName: 'Old Deleted', size: '1 Kg', sellingPrice: '9.000' })], catalog);
  assert.equal(l.is_temporary, 1); assert.equal(l.product_name, 'Old Deleted'); assert.equal(l.selling_price, 9);
});

test('a saved / edited ad-hoc line (isTemporary) keeps its flag even if a product with that code exists later', () => {
  const [l] = resolveLinesForSave([invLine({ isTemporary: true, code: 'rice-1kg', productName: 'Rice (special)', size: '1 Kg' })], catalog);
  assert.equal(l.is_temporary, 1); assert.equal(l.product_name, 'Rice (special)');
});

test('isAdhocLine: only isTemporary lines and copied lines outside the Price List', () => {
  assert.equal(isAdhocLine(invLine({ isTemporary: true, code: 'x' }), catalog), true);
  assert.equal(isAdhocLine(invLine({ fromQs: true, code: 'x' }), catalog), true);
  assert.equal(isAdhocLine(invLine({ fromQs: true, code: 'rice-1kg' }), catalog), false);
  assert.equal(isAdhocLine(invLine({ code: 'x' }), catalog), false); assert.equal(isAdhocLine(null, catalog), false);
  assert.equal(isAdhocLine(invLine({ fromQs: true, code: 'x' }), undefined), true);
});

test('resolveLinesForSave does not modify its inputs and tolerates empty input', () => {
  const items = [invLine({ fromQs: true, code: 'x-new', productName: 'X New', size: '1 Kg' })]; const snap = JSON.stringify(items); const cat = JSON.stringify(catalog);
  resolveLinesForSave(items, catalog);
  assert.equal(JSON.stringify(items), snap); assert.equal(JSON.stringify(catalog), cat);
  assert.deepEqual(resolveLinesForSave([], catalog), []); assert.deepEqual(resolveLinesForSave(null, null), []);
  assert.equal(resolveLinesForSave([invLine({ fromQs: true, code: 'k', productName: 'K' })], undefined)[0].product_name, 'K');
});

test('Quick Sale page: a saved quick sale keeps the hyphens of the name that was typed (B2) — only code-like names are prettified', () => {
  const page = read('src/modules/quick-sales/CreateQuickSales.jsx');
  const load = page.slice(page.indexOf('const processedItems = qs.items.map'), page.indexOf('setInvoiceItems(processedItems)'));
  assert.ok(load.includes('capitalizeWordStarts(item.product_name)') && load.includes('prettifyCodeName('), 'typed name kept, code-like name prettified');
  assert.ok(!/replace\(\/-\/g/.test(load), 'no hyphen-to-space on the loaded name');
});

test('Invoice page: consumes the quick sale AFTER the reset effect, copies lines + remark + private flag only, clears the state with navigate, keeps the customer empty', () => {
  const inv = read('src/modules/invoice/Invoice.jsx');
  const reset = inv.indexOf('}, [invoiceNo, location.pathname, resetInvoiceState]);');
  const consume = inv.indexOf('location.state?.fromQuickSale?.qsId');
  assert.ok(reset > 0 && consume > reset, 'the consuming effect is declared after the reset effect (that one clears the items synchronously)');
  const effect = inv.slice(consume, inv.indexOf('// Scroll to top when opening an invoice'));
  assert.ok(effect.includes("window.api.invoke('quickSales:get', fromQsId)") && effect.includes('let cancelled = false') && effect.includes('return () => { cancelled = true; }'), 'fetch with a cancel flag');
  for (const must of ['setInvoiceItems(quickSaleLinesToInvoiceItems(qs))', 'setRemark(qs.remark', 'setIsPrivateNote(qs.is_private_note === 1)', 'setSourceQsId(qs.qs_id)']) assert.ok(effect.includes(must), must);
  for (const never of ['setBuyer(', 'setCustomerId(', 'setMobileNo(', 'setAddress(', 'customer_name', 'customer_mobile', 'customer_address']) assert.ok(!effect.includes(never), `the customer must not be copied: ${never}`);
  assert.ok(effect.indexOf('setSourceQsId(qs.qs_id)') < effect.indexOf('navigate(location.pathname, { replace: true, state: {} })'), 'the state is cleared only after the data is set');
  assert.ok(!effect.includes('window.history.replaceState'), 'clear the state with the navigation API (CLAUDE.md)');
  assert.ok(!/consumedRef|usedRef/.test(effect), 'no once-only ref guard (StrictMode runs the effect twice)');
});

test('Invoice page: copied lines count as unsaved work, the reset clears the link, the save sends source_qs_id and the resolved (plain / ad-hoc) lines', () => {
  const inv = read('src/modules/invoice/Invoice.jsx');
  const dirty = inv.slice(inv.indexOf('const isDirty = useMemo'), inv.indexOf('const hasUnsavedChanges'));
  assert.ok(dirty.includes('(customerId || sourceQsId) && invoiceItems.length > 0') && dirty.includes('customerId, sourceQsId, invoiceItems'), 'isDirty');
  assert.ok(/setRemark\(''\);\n\s+setSourceQsId\(''\);/.test(inv), 'resetInvoiceState clears sourceQsId');
  const save = inv.slice(inv.indexOf('const performInvoiceSaveNow'), inv.indexOf('const savingRef = useRef(false)'));
  assert.ok(save.includes("const fromQs = !currentInvoiceId && sourceQsId ? sourceQsId : ''"), 'only a NEW invoice made from a quick sale');
  assert.ok(save.includes('items: resolveLinesForSave(invoiceItems, products),'), 'every save goes through the one mapping (plain lines stay plain, ad-hoc lines carry their own data)');
  assert.ok(!/products:create|products:update|new_product|getProducts/.test(save), 'the invoice SAVE never writes to / re-reads the Price List');
  assert.ok(save.includes('payload.source_qs_id = fromQs'), 'source id sent');
  assert.ok(save.indexOf('setSourceQsId(\'\')') > save.indexOf('data.error'), 'the link is cleared only after a successful save');
  assert.ok(inv.includes('Items copied from <strong>{sourceQsId}</strong>'), 'info bar');
});

test('Quick Sale page: the Convert button is only in the saved + clean branch, the popup is an accessible dialog, only the id travels, Ctrl+S is blocked while it is open', () => {
  const page = read('src/modules/quick-sales/CreateQuickSales.jsx');
  const clean = page.slice(page.indexOf(') : (currentQsId || !isNewSale) && ('), page.indexOf('Delete Quick Sale Confirmation Modal'));
  assert.ok(clean.includes('Convert to Invoice') && clean.includes('handlePrint'), 'next to Print, in the clean branch');
  assert.ok(!page.slice(0, page.indexOf(') : (currentQsId || !isNewSale) && (')).includes('setShowConvertModal(true)'), 'no other place opens it (e.g. the dirty Save branch)');
  assert.ok(page.includes("navigate('/invoice', { state: { fromQuickSale: { qsId: currentQsId } } })"), 'only the id travels');
  assert.ok(!/fromQuickSale: \{[^}]*(customer|name|mobile|address)/i.test(page), 'no customer data in the navigation state');
  const dlg = page.slice(page.indexOf('showConvertModal && ('), page.indexOf('export default CreateQuickSale'));
  assert.ok(dlg.includes('role="dialog"') && dlg.includes('aria-modal="true"') && dlg.includes('aria-labelledby="convert-sale-heading"') && dlg.includes('id="convert-sale-heading"') && dlg.includes('role="presentation"'), 'dialog semantics');
  assert.ok(dlg.includes('are copied to a new invoice (estimate)'), 'the popup says what is copied');
  assert.ok(!/not<\/span> copied|deleted automatically|Price List is not changed/.test(dlg), 'the popup is short: no explanatory paragraphs');
  assert.ok(page.includes('if (showForceNewModal || showDeleteModal || showConvertModal) return;') && page.includes('[showForceNewModal, showDeleteModal, showConvertModal]'), 'Ctrl+S ignored while the popup is open');
});

// ── review follow-ups (PR #1): a hand-typed quick-sale line whose code is the code of a Price List product ──
const qsRow = (o) => ({ product_code: 'rice-1kg', product_name: 'Rice', product_size: '1 Kg', packing_type: 'Pc', quantity: 1, selling_price: 55, is_temporary: 0, ...o });

test('quickSaleLinesToInvoiceItems carries the hand-typed flag (qsTemporary) — a picked line is not marked', () => {
  const [picked, typed] = quickSaleLinesToInvoiceItems({ items: [qsRow({ is_temporary: 0 }), qsRow({ is_temporary: 1 })] });
  assert.equal(picked.qsTemporary, false); assert.equal(typed.qsTemporary, true);
});

test('hand-typed quick-sale line with the SAME code as a Price List product: ad-hoc when it says something else (Unit / name / size), a normal line when it says exactly the same', () => {
  const [differentUnit, sameText, differentName, differentSize, picked] = quickSaleLinesToInvoiceItems({ items: [
    qsRow({ is_temporary: 1, packing_type: 'Box' }), qsRow({ is_temporary: 1 }), qsRow({ is_temporary: 1, product_name: 'Rice special' }),
    qsRow({ is_temporary: 1, product_size: '2 Kg' }), qsRow({ is_temporary: 0, packing_type: 'Box' })] });
  const lines = resolveLinesForSave([differentUnit, sameText, differentName, differentSize, picked], catalog);
  assert.deepEqual([lines[0].is_temporary, lines[0].packing_type, lines[0].product_code], [1, 'Box', 'rice-1kg'], 'Unit Box is kept, not replaced by the Price List Pc');
  assert.equal(lines[1].is_temporary, undefined, 'equal to the Price List product: normal line, nothing is lost');
  assert.equal(lines[2].is_temporary, 1); assert.equal(lines[2].product_name, 'Rice Special');
  assert.equal(lines[3].is_temporary, 1); assert.equal(lines[3].product_size, '2 Kg');
  assert.equal(lines[4].is_temporary, undefined, 'a line picked from the Price List (not hand-typed) stays normal');
  assert.equal(isAdhocLine({ fromQs: true, qsTemporary: true, code: 'rice-1kg', productName: ' RICE ', size: '1 kg', packingType: 'pc' }, catalog), false, 'case and blanks do not matter');
});

test('marathiKey: the code for normal lines and for ad-hoc lines equal to their Price List product; an own key for any other ad-hoc line (two items with one code never share a name)', () => {
  assert.equal(marathiKey(invLine({ code: 'rice-1kg', productName: 'Rice' }), catalog), 'rice-1kg');
  assert.equal(marathiKey(invLine({ isTemporary: true, code: 'rice-1kg', productName: 'Rice', size: '1 Kg', packingType: 'Pc' }), catalog), 'rice-1kg');
  // same NAME, other Unit / size: the product's stored Marathi name is reused (it belongs to the name; also works offline)
  assert.equal(marathiKey(invLine({ isTemporary: true, code: 'rice-1kg', productName: ' rice ', size: '5 Kg', packingType: 'Box' }), catalog), 'rice-1kg');
  const a = marathiKey(invLine({ isTemporary: true, code: 'rice-1kg', productName: 'Rice Special', size: '1 Kg' }), catalog);
  assert.notEqual(a, 'rice-1kg'); assert.match(a, /^adhoc:rice-1kg:rice special$/);
  assert.match(marathiKey(invLine({ isTemporary: true, code: 'x-new', productName: '  X   New ' }), catalog), /^adhoc:x-new:x new$/);
  assert.equal(marathiKey(invLine({ fromQs: true, code: 'gone', productName: 'Gone' }), catalog), 'adhoc:gone:gone');
});

test('Invoice page source guards (PR #1): new invoice clears the Price List choice; unsaved-change check sees Unit / ad-hoc data; an empty Price List is not "unloaded"; an edited ad-hoc line keeps its data', () => {
  const inv = read('src/modules/invoice/Invoice.jsx');
  const reset = inv.slice(inv.indexOf('const resetInvoiceState'), inv.indexOf('setSourceQsId(\'\');'));
  assert.ok(reset.includes('setPriceListChoice(null)'), 'resetInvoiceState clears the Price List choice');
  const dirty = inv.slice(inv.indexOf('const isDirty = useMemo'), inv.indexOf('const hasUnsavedChanges'));
  assert.ok(dirty.includes('curr.packingType') && dirty.includes('isAdhocLine(curr, products)') && dirty.includes('orig.is_temporary'), 'isDirty compares the ad-hoc status (a copied line is ad-hoc by rule) and its Unit / name / size');
  assert.ok(dirty.includes('tidyName') && dirty.includes('.toLowerCase()'), 'names are compared without case (a non-Latin name such as "чай" is not capitalised by the add box but is by the loader)');
  assert.ok(inv.includes('fromQs && !productsLoaded') && !inv.includes('fromQs && products.length === 0'), 'the conversion guard waits for the answer, not for a non-empty list');
  assert.ok(inv.includes('setProductsLoaded(true)'));
  const add = inv.slice(inv.indexOf('const handleAddItem'), inv.indexOf('const handleEditItem'));
  assert.ok(add.includes('matchesCatalog(') && add.includes('newItem.wasTemporary'), 'handleAddItem keeps own data unless it equals the Price List product');
  const edit = inv.slice(inv.indexOf('const handleEditItem'), inv.indexOf('const handleDeleteItem'));
  assert.ok(edit.includes('wasTemporary'), 'handleEditItem remembers the line was ad-hoc');
  assert.ok(inv.includes('marathiKey(i, products)') && read('src/modules/invoice/generateInvoicePDF.js').includes('item.marathiKey'), 'Marathi names are keyed per line identity');
});
