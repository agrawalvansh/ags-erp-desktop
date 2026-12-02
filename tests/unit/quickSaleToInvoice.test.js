// "Convert Quick Sale to Invoice" (2.8.0): the pure helper (line mapping + which lines need a new product) and source guards for the
// two pages. The backend half is tests/integration/chg038-qs-to-invoice.cjs; the real screens are tests/integration/quick-sale-to-invoice-ui.cjs.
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
const { quickSaleLinesToInvoiceItems, resolveLinesForSave, titleCaseName } = require(path.join(tmp, 'bundle.cjs'));
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8').replace(/\r\n/g, '\n');

const qs = {
  qs_id: 'QS-7', qs_date: '2026-12-01', remark: 'x', customer_name: 'Ram Lal', customer_mobile: '9999999999', customer_address: 'Pune',
  items: [
    { id: 1, product_code: 'rice-1kg', product_name: 'rice', product_size: '1 Kg', packing_type: 'Pc', quantity: 2.5, selling_price: 55, is_temporary: 0, resolved_name: 'Rice' },
    { id: 2, product_code: 'soap-bar-100g', product_name: 'soap-bar', product_size: '100 g', packing_type: 'Pc', quantity: 3, selling_price: 30, is_temporary: 1 },
    { id: 3, product_code: null, product_name: '', resolved_name: 'Named By Join', product_size: '', resolved_size: '5 L', packing_type: '', resolved_packing_type: 'Box', quantity: 1, selling_price: 99.5, is_temporary: 0 },
  ],
};

test('titleCaseName: hyphens become spaces, every word starts with a capital', () => {
  assert.equal(titleCaseName('basmati-rice premium'), 'Basmati Rice Premium'); assert.equal(titleCaseName(''), ''); assert.equal(titleCaseName(null), '');
});

test('quick-sale lines become invoice lines: names, size, packing, 3-decimal quantity / rate, exact amount — and NO customer data', () => {
  const out = quickSaleLinesToInvoiceItems(qs);
  assert.equal(out.length, 3);
  assert.deepEqual(out[0], { code: 'rice-1kg', product_code: 'rice-1kg', productName: 'Rice', storedName: 'rice', size: '1 Kg', quantity: '2.500', packingType: 'Pc', sellingPrice: '55.000', amount: '137.500' });
  assert.equal(out[1].productName, 'Soap Bar'); assert.equal(out[1].quantity, '3.000'); assert.equal(out[1].amount, '90.000');
  assert.deepEqual([out[2].code, out[2].productName, out[2].size, out[2].packingType, out[2].sellingPrice], [null, 'Named By Join', '5 L', 'Box', '99.500']);
  for (const line of out) assert.ok(!Object.keys(line).some((k) => /customer|buyer|mobile|address/i.test(k)), 'no customer field on a line');
  assert.deepEqual(quickSaleLinesToInvoiceItems(null), []); assert.deepEqual(quickSaleLinesToInvoiceItems({}), []);
});

const catalog = [
  { code: 'rice-1kg', name: 'Rice', size: '1 Kg', packing_type: 'Pc', selling_price: 50 },
  { code: 'Oil-1-L.', name: 'Oil', size: '1 L', packing_type: 'Pc', selling_price: 140 },
];
const invLine = (o) => ({ code: null, productName: '', size: '', quantity: '1.000', packingType: 'Pc', sellingPrice: '10.000', ...o });

test('resolveLinesForSave: a catalog line is sent as it is; nothing is flagged as new', () => {
  const [l] = resolveLinesForSave([invLine({ code: 'rice-1kg', productName: 'Rice', size: '1 Kg', quantity: '2.500', sellingPrice: '55.000' })], catalog);
  assert.deepEqual(l, { product_code: 'rice-1kg', quantity: 2.5, selling_price: 55 });
});

test('resolveLinesForSave: an existing product with the same name + size (or the same normalised code) is used — its code replaces the line code, the line keeps its own rate, no new_product', () => {
  const [byName, byCode] = resolveLinesForSave([
    invLine({ code: 'rice-1-kg-old', productName: 'rice', size: '1 kg', sellingPrice: '77.000' }),
    invLine({ code: null, productName: 'Oil', size: '1 L', sellingPrice: '150.000' })], catalog);
  assert.deepEqual(byName, { product_code: 'rice-1kg', quantity: 1, selling_price: 77 });
  assert.equal(byCode.product_code, 'Oil-1-L.'); assert.equal(byCode.selling_price, 150); assert.ok(!('new_product' in byCode));
});

test('resolveLinesForSave: a hand-typed item carries new_product (trimmed name / size, packing default Pc) and a generated code when it has none', () => {
  const [a, b] = resolveLinesForSave([
    invLine({ code: 'soap-bar-100g', productName: ' Soap Bar ', size: ' 100 g ', packingType: 'Box', sellingPrice: '30.000', quantity: '3.000' }),
    invLine({ code: null, productName: 'Soap Bar', size: '100 g', packingType: '' })], catalog);
  assert.deepEqual(a, { product_code: 'soap-bar-100g', quantity: 3, selling_price: 30, new_product: { name: 'Soap Bar', size: '100 g', packing_type: 'Box' } });
  assert.equal(b.product_code, 'soap-bar-100-g'); assert.equal(b.new_product.packing_type, 'Pc');
});

test('a hyphenated name is never renamed: the display shows "Parle G" but the product is found / created as "Parle-G"', () => {
  const lines = quickSaleLinesToInvoiceItems({ items: [{ product_code: 'parle-g', product_name: 'Parle-G', product_size: '', packing_type: 'Pc', quantity: 1, selling_price: 10, is_temporary: 1 }] });
  assert.equal(lines[0].productName, 'Parle G', 'display name as in every loader'); assert.equal(lines[0].storedName, 'Parle-G');
  const [created] = resolveLinesForSave(lines, catalog);
  assert.equal(created.new_product.name, 'Parle-G', 'the Price List gets the name exactly as it was typed');
  const [matched] = resolveLinesForSave(lines, [...catalog, { code: 'parle-g-biscuit', name: 'Parle-G', size: '', packing_type: 'Pc', selling_price: 5 }]);
  assert.equal(matched.product_code, 'parle-g-biscuit'); assert.ok(!('new_product' in matched), 'an existing "Parle-G" is matched by its real name');
});

test('resolveLinesForSave does not modify its inputs and tolerates empty input', () => {
  const items = [invLine({ code: 'x-new', productName: 'X New', size: '1 Kg' })]; const snap = JSON.stringify(items); const cat = JSON.stringify(catalog);
  resolveLinesForSave(items, catalog);
  assert.equal(JSON.stringify(items), snap); assert.equal(JSON.stringify(catalog), cat);
  assert.deepEqual(resolveLinesForSave([], catalog), []); assert.deepEqual(resolveLinesForSave(null, null), []);
  assert.equal(resolveLinesForSave([invLine({ code: 'k', productName: 'K' })], undefined)[0].new_product.name, 'K');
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

test('Invoice page: copied lines count as unsaved work, the reset clears the link, the save sends source_qs_id and resolved lines (only for copied lines)', () => {
  const inv = read('src/modules/invoice/Invoice.jsx');
  const dirty = inv.slice(inv.indexOf('const isDirty = useMemo'), inv.indexOf('const hasUnsavedChanges'));
  assert.ok(dirty.includes('(customerId || sourceQsId) && invoiceItems.length > 0') && dirty.includes('customerId, sourceQsId, invoiceItems'), 'isDirty');
  assert.ok(/setRemark\(''\);\n\s+setSourceQsId\(''\);/.test(inv), 'resetInvoiceState clears sourceQsId');
  const save = inv.slice(inv.indexOf('const performInvoiceSaveNow'), inv.indexOf('const savingRef = useRef(false)'));
  assert.ok(save.includes("const fromQs = !currentInvoiceId && sourceQsId ? sourceQsId : ''"), 'only a NEW invoice made from a quick sale');
  assert.ok(save.includes('fromQs ? resolveLinesForSave(invoiceItems, products) : null') && save.includes('items: resolvedLines || invoiceItems.map'), 'normal invoices keep the plain mapping');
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
  assert.ok(/not<\/span> copied/.test(dlg) && dlg.includes('deleted automatically when the invoice is saved') && dlg.includes('If you leave the invoice without saving, it stays'), 'the popup says what happens');
  assert.ok(page.includes('if (showForceNewModal || showDeleteModal || showConvertModal) return;') && page.includes('[showForceNewModal, showDeleteModal, showConvertModal]'), 'Ctrl+S ignored while the popup is open');
});
