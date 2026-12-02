// Quick Sale: optional customer name / mobile / address (2.8.0) — printed on the LEFT like the invoice's BILL TO block —
// plus the wiring of the three fields through the screen, the list search and the backend, and the 2.8.0 migration clean-up.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const esbuild = require('esbuild');
const { jsPDF } = require('jspdf');

const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-qscust-'));
const entry = path.join(tmp, 'entry.js');
const importPath = (f) => JSON.stringify(path.join(root, f).replace(/\\/g, '/'));
fs.writeFileSync(entry, `export * as quick from ${importPath('src/modules/quick-sales/generateQuickSalePDF.js')};\nexport * as invoice from ${importPath('src/modules/invoice/generateInvoicePDF.js')};`);
esbuild.buildSync({ entryPoints: [entry], outfile: path.join(tmp, 'bundle.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'error', loader: { '.js': 'jsx' } });
const M = require(path.join(tmp, 'bundle.cjs'));

const MM = 72 / 25.4;
const items = Array.from({ length: 14 }, (_, i) => ({
  productName: i % 3 ? 'Fortune Soyabean Oil Refined' : 'Basmati Rice Premium Aged Long Grain', size: '1 Kg', quantity: 2.5, packingType: 'Pc',
  sellingPrice: 165, costPrice: 150, amount: 412.5, code: 'p' + i, itemRemark: 'Deliver by evening',
}));
const raw = (res) => Buffer.from(res.pdfBase64, 'base64').toString('latin1');
const pages = (res) => [...raw(res).matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) =>
  [...m[1].matchAll(/([\d.]+) ([\d.]+) Td\s*\n?\((.*?)\) Tj/g)].map((r) => ({ xmm: +r[1] / MM, fromBottom: +r[2] / MM, t: r[3] }))
);
const base = (paper, n, extra = {}) => ({
  qsId: 'QS-295', saleDate: '2026-11-24', invoiceItems: Array.from({ length: n }, (_, i) => ({ ...items[i % items.length], code: 'p' + i })),
  total: 5775, roundOff: 0, grandTotal: 5775, remark: 'cash paid.', paper, ...extra,
});
const LONG_NAME = 'Shree Mahalaxmi Stainless Steel and Pooja Bhandar Wholesale Traders';
const LONG_ADDR = 'Shop 12, Ground Floor, Sarafa Bazaar Road, Near Clock Tower, Opposite Old Bus Stand, Nashik, Maharashtra 422001';
const make = (paper, n, extra) => M.quick.generateQuickSalePDF(base(paper, n, extra));

test('blank customer details print exactly the same as before the fields existed', () => {
  for (const paper of ['A5', 'A4']) {
    const plain = pages(make(paper, 6));
    for (const blank of [{}, { customerName: '', customerMobile: '', customerAddress: '' }, { customerName: '   ', customerMobile: null, customerAddress: undefined }]) {
      assert.deepEqual(pages(make(paper, 6, blank)), plain, `${paper}: blank details must not change the page`);
    }
    assert.ok(!plain.flat().some((r) => r.t === 'BILL TO'), `${paper}: no BILL TO caption without details`);
  }
});

test('filled details print on the left under BILL TO, the right block does not move, the table starts below them', () => {
  for (const paper of ['A5', 'A4']) {
    const margin = paper === 'A5' ? 8 : 14;
    const plain = pages(make(paper, 6))[0];
    const withD = pages(make(paper, 6, { customerName: 'Ram Lal', customerMobile: '98765 43210', customerAddress: 'Shop 4 Main Road Pune' }))[0];
    const get = (runs, t) => runs.find((r) => r.t === t);
    assert.ok(get(withD, 'BILL TO'), 'BILL TO caption'); assert.ok(get(withD, 'Ram Lal')); assert.ok(get(withD, 'Mobile: 98765 43210'));
    const addr = withD.find((r) => r.t.includes('Shop 4 Main Road Pune'));
    assert.ok(addr, 'address');
    for (const t of ['BILL TO', 'Ram Lal', 'Mobile: 98765 43210']) assert.ok(Math.abs(get(withD, t).xmm - margin) < 0.6, `${paper} "${t}" starts at the left margin (${get(withD, t).xmm.toFixed(1)} mm)`);
    // the right block (QS Number / Date) is exactly where it was
    for (const t of ['QS Number:', 'QS-295']) assert.deepEqual([get(withD, t).xmm, get(withD, t).fromBottom], [get(plain, t).xmm, get(plain, t).fromBottom], `${paper} right block "${t}" moved`);
    // order top to bottom: BILL TO, name, address, mobile, then the table header
    const y = (t) => get(withD, t).fromBottom;
    assert.ok(y('BILL TO') > y('Ram Lal') && y('Ram Lal') > addr.fromBottom && addr.fromBottom > y('Mobile: 98765 43210'));
    assert.ok(y('Mobile: 98765 43210') > get(withD, 'Product').fromBottom + 1, `${paper}: the table must start below the customer block`);
  }
});

test('a mobile only, or a name only, is enough to print the block (no "Walk-in Customer" default)', () => {
  for (const paper of ['A5', 'A4']) {
    const onlyMobile = pages(make(paper, 3, { customerMobile: '9999999999' }))[0].map((r) => r.t);
    assert.ok(onlyMobile.includes('BILL TO') && onlyMobile.includes('Mobile: 9999999999'));
    assert.ok(!onlyMobile.some((t) => /Walk-in/i.test(t)));
    const onlyName = pages(make(paper, 3, { customerName: 'Sita' }))[0].map((r) => r.t);
    assert.ok(onlyName.includes('BILL TO') && onlyName.includes('Sita') && !onlyName.some((t) => t.startsWith('Mobile:')));
  }
});

test('a very long name and address wrap inside the left column: nothing off the page, no blank page, NOTE and totals stay together (A5 and A4, 1-40 items)', () => {
  for (const paper of ['A5', 'A4']) {
    const w = paper === 'A5' ? 148 : 210;
    for (let n = 1; n <= 40; n++) {
      const pgs = pages(make(paper, n, { customerName: LONG_NAME, customerMobile: '98765 43210', customerAddress: LONG_ADDR }));
      const runs = pgs.flat();
      assert.ok(pgs.every((p) => p.length > 0), `${paper} ${n} items: blank page`);
      assert.ok(Math.min(...runs.map((r) => r.fromBottom)) >= 6, `${paper} ${n} items: text below the bottom margin`);
      assert.ok(runs.every((r) => r.xmm >= 7.5 && r.xmm < w), `${paper} ${n} items: text off the side`);
      const find = (t) => pgs.findIndex((p) => p.some((r) => r.t === t));
      assert.equal(find('Subtotal'), find('Grand Total'), `${paper} ${n} items: Subtotal and Grand Total split`);
      assert.equal(find('NOTE:'), find('Subtotal'), `${paper} ${n} items: NOTE and totals split`);
    }
    // the name is far wider than the left column, so it wraps onto several lines — and nothing is lost
    const first = pages(make(paper, 3, { customerName: LONG_NAME, customerMobile: '98765 43210', customerAddress: LONG_ADDR }))[0];
    const nameLines = first.filter((r) => LONG_NAME.includes(r.t) && r.t.length > 3);
    assert.ok(nameLines.length >= 2, `${paper}: the long name must wrap`);
    assert.equal(nameLines.map((r) => r.t).join(' '), LONG_NAME);
    const addrRuns = first.filter((r) => LONG_ADDR.includes(r.t) && r.t.length > 3 && !LONG_NAME.includes(r.t));
    const addrText = addrRuns.map((r) => r.t).join(' ');
    assert.ok(addrText.includes('Shop 12') && addrText.includes('422001'), `${paper}: the whole address is printed`);
    assert.ok(addrRuns.length >= 2, `${paper}: the long address must wrap`);
    // every wrapped line is MEASURED (real font metrics): it must fit the left column and so never reach the right-hand block
    const L = paper === 'A5' ? { margin: 8, detail: 52, big: 10, body: 8 } : { margin: 14, detail: 62, big: 11, body: 9 };
    const leftMax = w - L.margin - L.detail - L.margin - 5;
    const meter = new jsPDF({ unit: 'mm', format: paper.toLowerCase() });
    meter.setFont('helvetica', 'bold'); meter.setFontSize(L.big);
    for (const r of nameLines) assert.ok(meter.getTextWidth(r.t) <= leftMax + 0.1, `${paper}: name line "${r.t}" is ${meter.getTextWidth(r.t).toFixed(1)} mm, column is ${leftMax} mm`);
    meter.setFont('helvetica', 'normal'); meter.setFontSize(L.body);
    for (const r of addrRuns) assert.ok(meter.getTextWidth(r.t) <= leftMax + 0.1, `${paper}: address line "${r.t}" is ${meter.getTextWidth(r.t).toFixed(1)} mm, column is ${leftMax} mm`);
    assert.ok(meter.getTextWidth('Mobile: 98765 43210') <= leftMax);
    // the table starts below the whole (tall) customer block, even when it is taller than the right-hand block
    const tableTop = first.find((r) => r.t === 'Product').fromBottom;
    const leftBlock = first.filter((r) => r.xmm < 20 && (r.t === 'BILL TO' || r.t === 'Mobile: 98765 43210' || LONG_NAME.includes(r.t) || LONG_ADDR.includes(r.t)) && r.t.length > 3);
    assert.ok(Math.min(...leftBlock.map((r) => r.fromBottom)) > tableTop + 1, `${paper}: the table must start below the long customer block`);
  }
});

test('wiring: the three fields are saved, loaded, tracked as unsaved changes, sent to the PDF, searched, and stored by the backend', () => {
  const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8').replace(/\r\n/g, '\n');
  const page = read('src/modules/quick-sales/CreateQuickSales.jsx');
  for (const id of ['qs-customer-name', 'qs-mobile-number', 'qs-address']) {
    assert.ok(page.includes(`id="${id}"`) && page.includes(`htmlFor="${id}"`), `${id}: input with its label`);
  }
  assert.ok(page.includes('customer_name: customerName.trim()') && page.includes('customer_mobile: customerMobile.trim()') && page.includes('customer_address: customerAddress.trim()'), 'save payload');
  assert.ok(page.includes("setCustomerName(qs.customer_name || '')") && page.includes("setCustomerMobile(qs.customer_mobile || '')") && page.includes("setCustomerAddress(qs.customer_address || '')"), 'load for edit');
  const build = page.slice(page.indexOf('const buildPDFData'), page.indexOf('if (printMarathi)'));
  assert.ok(build.includes('customerName,') && build.includes('customerMobile,') && build.includes('customerAddress,'), 'buildPDFData passes the fields to the PDF');
  const dirty = page.slice(page.indexOf('const isDirty = useMemo'), page.indexOf('const hasUnsavedChanges'));
  assert.ok(dirty.includes('customerName.trim() || customerMobile.trim() || customerAddress.trim()'), 'a populated field makes a NEW sale dirty');
  assert.ok(dirty.includes('originalData.customer_name') && dirty.includes('originalData.customer_mobile') && dirty.includes('originalData.customer_address'), 'edit mode compares all three');
  assert.ok(dirty.includes('customerName, customerMobile, customerAddress]);'), 'in the useMemo dependency list');
  const reset = page.slice(page.indexOf('const resetState'), page.indexOf('whole numbers plain'));
  assert.ok(reset.includes("setCustomerName('')") && reset.includes("setCustomerMobile('')") && reset.includes("setCustomerAddress('')"), 'resetState clears them');
  const list = read('src/modules/quick-sales/ListQuickSales.jsx');
  assert.ok(list.includes('s.customer_name') && list.includes('s.customer_mobile'), 'the list search covers name and mobile');
  const ipc = read('ipcHandlers.js');
  const create = ipc.slice(ipc.indexOf("'quickSales:create'"), ipc.indexOf("'quickSales:getAll'"));
  assert.ok(create.includes('cleanCustomerDetails(data)') && create.includes('is_private_note, customer_name, customer_mobile, customer_address)'), 'create stores them');
  const update = ipc.slice(ipc.indexOf("'quickSales:update'"), ipc.indexOf("'quickSales:delete'"));
  assert.ok(update.includes('cleanCustomerDetails(data, { keepMissing: true })') && update.includes('COALESCE(?, customer_name)'), 'update stores them and keeps them when not sent');
  assert.ok(/SELECT qs_id, qs_date, total, remark, customer_name, customer_mobile, customer_address\s+FROM quick_sales/.test(ipc), 'getAll returns them');
});

test('migrations: the code starts at v7 (v1-v6 were removed in 2.8.0); the removed helpers are gone', () => {
  const dbSrc = fs.readFileSync(path.join(root, 'db.js'), 'utf8').replace(/\r\n/g, '\n');
  const block = dbSrc.slice(dbSrc.indexOf('const MIGRATIONS = ['), dbSrc.indexOf('// A data file from before 2.7.0'));
  assert.deepEqual([...block.matchAll(/version: (\d+)/g)].map((m) => +m[1]), [7], 'only migration v7 is left');
  assert.ok(dbSrc.includes('const FIRST_SUPPORTED_VERSION = 6;'));
  const refuse = dbSrc.indexOf('if (tooOld) throw new Error(tooOld);');
  assert.ok(refuse > 0 && refuse < dbSrc.indexOf('CREATE TABLE IF NOT EXISTS products'), 'the refusal runs before the first CREATE TABLE');
  for (const gone of ['wholeRupeeMigration', 'prodAlignment', 'settleApproved', 'backupBeforeMigration', 'recomputeAllInvoices']) assert.ok(!dbSrc.includes(gone), `${gone} must not come back into db.js`);
  for (const f of ['shared/wholeRupeeMigration.js', 'shared/prodAlignment.js', 'shared/settleApproved.js']) assert.ok(!fs.existsSync(path.join(root, f)), `${f} was deleted`);
});

test('the BILL TO and QS DETAILS captions are the same size, black, and bigger than the old 7 / 8 pt', () => {
  for (const [paper, size] of [['A5', 9], ['A4', 10]]) {
    const info = {};
    for (const m of raw(make(paper, 3, { customerName: 'Ram Lal' })).matchAll(/stream\n([\s\S]*?)\nendstream/g)) {
      let fontSize = 0; let gray = null;
      for (const tok of m[1].matchAll(/\/F\d+ ([\d.]+) Tf|([\d.]+) g\b|\((.*?)\) Tj/g)) {
        if (tok[1]) fontSize = +tok[1];
        else if (tok[2] !== undefined) gray = +tok[2];
        else if (tok[3] === 'BILL TO' || tok[3] === 'QS DETAILS') info[tok[3]] = { fontSize, gray };
      }
    }
    assert.ok(info['BILL TO'] && info['QS DETAILS'], `${paper}: both captions are printed`);
    assert.equal(info['BILL TO'].fontSize, info['QS DETAILS'].fontSize, `${paper}: BILL TO and QS DETAILS must be the same size`);
    assert.equal(info['BILL TO'].fontSize, size, `${paper}: caption size`);
    assert.equal(info['BILL TO'].gray, 0, `${paper}: BILL TO is black`);
    assert.equal(info['QS DETAILS'].gray, 0, `${paper}: QS DETAILS is black`);
  }
});

test('the invoice PDF captions (BILL TO / ESTIMATE DETAILS) match the Quick Sale ones: same size, black', () => {
  const captionStyle = (res, names) => {
    const info = {};
    for (const m of raw(res).matchAll(/stream\n([\s\S]*?)\nendstream/g)) {
      let fontSize = 0; let gray = null;
      for (const tok of m[1].matchAll(/\/F\d+ ([\d.]+) Tf|([\d.]+) g\b|\((.*?)\) Tj/g)) {
        if (tok[1]) fontSize = +tok[1];
        else if (tok[2] !== undefined) gray = +tok[2];
        else if (names.includes(tok[3])) info[tok[3]] = { fontSize, gray };
      }
    }
    return info;
  };
  for (const [paper, size] of [['A5', 9], ['A4', 10]]) {
    const inv = captionStyle(M.invoice.generateInvoicePDF({
      invoiceNo: 'E-1', invoiceDate: '2026-11-22', buyer: 'Vansh', customerId: 'AGS-C-2', address: 'Pune', mobileNo: '9999999999',
      invoiceItems: items.slice(0, 3), total: 1000, packing: 0, freight: 0, riksha: 0, roundOff: 0, grandTotal: 1000, remark: '', payments: [], paper,
    }), ['BILL TO', 'ESTIMATE DETAILS']);
    const qs = captionStyle(make(paper, 3, { customerName: 'Ram Lal' }), ['BILL TO', 'QS DETAILS']);
    assert.ok(inv['BILL TO'] && inv['ESTIMATE DETAILS'], `${paper}: both invoice captions are printed`);
    assert.equal(inv['BILL TO'].fontSize, inv['ESTIMATE DETAILS'].fontSize, `${paper}: invoice captions are the same size`);
    assert.equal(inv['BILL TO'].fontSize, size); assert.equal(inv['BILL TO'].fontSize, qs['BILL TO'].fontSize, `${paper}: invoice = quick sale`);
    assert.equal(inv['BILL TO'].gray, 0); assert.equal(inv['ESTIMATE DETAILS'].gray, 0);
  }
});

test('screen: the customer labels look like the "Product Name" label (same dark colour, size and weight)', () => {
  const page = fs.readFileSync(path.join(root, 'src/modules/quick-sales/CreateQuickSales.jsx'), 'utf8').replace(/\r\n/g, '\n');
  const product = page.match(/<label htmlFor="qs-product" className="([^"]+)"/)[1];
  for (const id of ['qs-customer-name', 'qs-mobile-number', 'qs-address']) {
    const cls = page.match(new RegExp(`<label htmlFor="${id}" className="([^"]+)"`))[1];
    assert.equal(cls, product, `${id}: label class must equal the Product Name label class`);
  }
});

test('cleanCustomerDetails: trims, collapses blanks, caps lengths, ignores non-text; update keeps what is not sent', () => {
  const { cleanCustomerDetails, LIMITS } = require('../../shared/customerDetails');
  assert.deepEqual(LIMITS, { name: 100, mobile: 20, address: 300 });
  assert.deepEqual(cleanCustomerDetails({ customer_name: '  Ram \t Lal ', customer_mobile: ' 98 ', customer_address: 'A\nB' }),
    { customer_name: 'Ram Lal', customer_mobile: '98', customer_address: 'A B' });
  assert.deepEqual(cleanCustomerDetails({}), { customer_name: '', customer_mobile: '', customer_address: '' });
  assert.deepEqual(cleanCustomerDetails({ customer_name: 5, customer_mobile: {}, customer_address: null }), { customer_name: '', customer_mobile: '', customer_address: '' });
  assert.equal(cleanCustomerDetails({ customer_name: 'x'.repeat(200) }).customer_name.length, 100);
  // update: a field that was not sent is null (SQL keeps the stored value), a field sent as "" is "" (clears it)
  assert.deepEqual(cleanCustomerDetails({ customer_name: '' }, { keepMissing: true }), { customer_name: '', customer_mobile: null, customer_address: null });
  assert.deepEqual(cleanCustomerDetails(undefined, { keepMissing: true }), { customer_name: null, customer_mobile: null, customer_address: null });
});
