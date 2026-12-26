// Invoice "Add Item": the Price List is only written when the user ticks the box next to the rate (default: ticked for a NEW product,
// unticked for an existing one). `planPriceListSync` is the one pure rule the page uses to show the box and to decide what to write.
// The real screen is tests/integration/invoice-pricelist-sync-ui.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-plsync-'));
const entry = path.join(tmp, 'entry.js');
fs.writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/utils/productUtils.js').replace(/\\/g, '/'))};`);
esbuild.buildSync({ entryPoints: [entry], outfile: path.join(tmp, 'bundle.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'error' });
const { planPriceListSync, matchesCatalog } = require(path.join(tmp, 'bundle.cjs'));
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8').replace(/\r\n/g, '\n');

const rice = { code: 'rice-1-kg', name: 'Rice', size: '1 Kg', packing_type: 'Kg', cost_price: 40, selling_price: 55 };
const soap = { code: 'soap-100-g', name: 'Soap', size: '100 g', packing_type: 'Pc', cost_price: 20, selling_price: 30 };
const products = [rice, soap];
// the form after the user picked `rice` from the list
const picked = (over = {}) => ({ code: rice.code, productName: 'Rice', size: '1 Kg', packingType: 'Kg', sellingPrice: '55', originalProduct: rice, ...over });

test('unchanged existing product: nothing to decide (no tick-box)', () => {
  assert.equal(planPriceListSync(picked(), products).kind, 'none');
  assert.equal(planPriceListSync(picked({ sellingPrice: '55.000' }), products).kind, 'none', 'same rate typed with decimals');
});

test('existing product, rate typed differently -> update (rate only)', () => {
  const p = planPriceListSync(picked({ sellingPrice: '60' }), products);
  assert.equal(p.kind, 'update'); assert.equal(p.code, rice.code); assert.equal(p.priceChanged, true); assert.equal(p.packingChanged, false); assert.equal(p.listPrice, 55);
});

test('existing product, Unit changed -> update (Unit only); both -> both flags', () => {
  const u = planPriceListSync(picked({ packingType: 'Pc' }), products);
  assert.deepEqual([u.kind, u.priceChanged, u.packingChanged], ['update', false, true]);
  const b = planPriceListSync(picked({ packingType: 'Pc', sellingPrice: '70' }), products);
  assert.deepEqual([b.kind, b.priceChanged, b.packingChanged], ['update', true, true]);
});

test('no rate typed yet -> nothing to decide', () => {
  assert.equal(planPriceListSync(picked({ sellingPrice: '' }), products).kind, 'none');
  assert.equal(planPriceListSync(picked({ sellingPrice: '0' }), products).kind, 'none');
});

test('brand-new name -> create, with the generated code (ticked by default on screen)', () => {
  const p = planPriceListSync({ code: '', productName: 'Tea Leaf', size: '250 g', packingType: 'Pc', sellingPrice: '90', originalProduct: null }, products);
  assert.equal(p.kind, 'create'); assert.equal(p.code, 'tea-leaf-250-g');
  assert.equal(planPriceListSync({ code: '', productName: 'Tea Leaf', size: '', packingType: 'Pc', sellingPrice: '', originalProduct: null }, products).kind, 'create', 'a rate is not needed to offer the box');
  assert.equal(planPriceListSync({ code: '', productName: '  ', size: '', sellingPrice: '5' }, products).kind, 'none', 'empty name');
});

test('full name of an existing product typed WITHOUT picking it: an update decision on that product — never a silent overwrite', () => {
  const p = planPriceListSync({ code: '', productName: 'rice', size: '1 kg', packingType: 'Kg', sellingPrice: '99', originalProduct: null }, products);
  assert.equal(p.kind, 'update'); assert.equal(p.code, rice.code); assert.equal(p.listPrice, 55);
  assert.equal(planPriceListSync({ code: '', productName: 'Rice', size: '1 Kg', packingType: 'Kg', sellingPrice: '55', originalProduct: null }, products).kind, 'none');
});

test('picked product, then name / size retyped: compared with the product that now matches, else create', () => {
  const toSoap = planPriceListSync(picked({ productName: 'Soap', size: '100 g', sellingPrice: '35', packingType: 'Pc' }), products);
  assert.deepEqual([toSoap.kind, toSoap.code, toSoap.listPrice], ['update', soap.code, 30]);
  const fresh = planPriceListSync(picked({ size: '2 Kg' }), products);
  assert.deepEqual([fresh.kind, fresh.code], ['create', 'rice-2-kg']);
});

test('ad-hoc line (no Price List product): no decision; an ad-hoc line that points at a real product is compared like a normal one', () => {
  assert.deepEqual(planPriceListSync({ code: 'one-off-5-l', productName: 'One Off', size: '5 L', packingType: 'Box', sellingPrice: '10', adhoc: true, originalProduct: null }, products), { kind: 'none', code: 'one-off-5-l' });
  assert.equal(planPriceListSync(picked({ packingType: 'Pc' }), products).kind, 'update');
  // a code with no product and no original: left alone
  assert.equal(planPriceListSync({ code: 'gone-1', productName: 'Gone', size: '', packingType: 'Pc', sellingPrice: '5', originalProduct: null }, products).kind, 'none');
});

test('Invoice page: the box exists, defaults are new=ticked / existing=unticked, and no write happens unless ticked (source guard)', () => {
  const src = read('src', 'modules', 'invoice', 'Invoice.jsx');
  assert.match(src, /planPriceListSync/);
  assert.match(src, /id="inv-pricelist-sync"/);
  assert.match(src, /plan\.kind === 'create'/, 'the default is ticked only for a new product');
  assert.match(src, /wantsPriceList/);
  // the only two Price List writes of the add-item flow are behind the choice
  const handler = src.slice(src.indexOf('const handleAddItem'), src.indexOf('const handleEditItem'));
  assert.equal((handler.match(/products:update/g) || []).length, 1);
  assert.equal((handler.match(/products:create/g) || []).length, 1);
  assert.ok(/if \(wantsPriceList\)[\s\S]*products:update/.test(handler) || /wantsPriceList[\s\S]{0,400}products:update/.test(handler), 'products:update only when ticked');
  assert.ok(/wantsPriceList[\s\S]{0,400}products:create/.test(handler), 'products:create only when ticked');
});

test('matchesCatalog: name, size AND Unit must all be the same (case / blanks ignored); anything else keeps a line\'s own data', () => {
  const line = (o) => ({ productName: 'Rice', size: '1 Kg', packingType: 'Kg', ...o });
  assert.equal(matchesCatalog(line(), rice), true);
  assert.equal(matchesCatalog(line({ productName: '  rice ', size: '1  KG', packingType: 'kg' }), rice), true);
  assert.equal(matchesCatalog(line({ packingType: 'Pc' }), rice), false);
  assert.equal(matchesCatalog(line({ productName: 'Rice Special' }), rice), false);
  assert.equal(matchesCatalog(line({ size: '2 Kg' }), rice), false);
  assert.equal(matchesCatalog(line(), null), false); assert.equal(matchesCatalog(null, rice), false);
});
