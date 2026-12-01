// Guard: every page prints / saves PDFs through the shared helper (usePdfActions -> pdfActions.js), so the
// messages and the Save-as dialog behave the same everywhere. A page that talks to the print channels itself,
// or "downloads" a PDF through a browser link, would silently bring the old, inconsistent behaviour back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..', 'src');
const ALLOWED = new Set([path.join('utils', 'pdfActions.js')]);

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return walk(full);
    return /\.(jsx?|tsx?)$/.test(e.name) ? [full] : [];
  });
}

test('no page calls the print channels or builds a PDF download link itself', () => {
  const offenders = [];
  for (const file of walk(root)) {
    const rel = path.relative(root, file);
    if (ALLOWED.has(rel)) continue;
    const src = fs.readFileSync(file, 'utf8');
    if (/print:(pdf|savePdf|listPrinters|showInFolder)/.test(src)) offenders.push(`${rel}: calls a print channel directly`);
    if (/application\/pdf/.test(src) && /createObjectURL/.test(src)) offenders.push(`${rel}: builds its own PDF download`);
  }
  assert.deepEqual(offenders, [], offenders.join('\n'));
});

test('the printable pages use the shared hook', () => {
  const pages = [
    'modules/invoice/Invoice.jsx',
    'modules/quick-sales/CreateQuickSales.jsx',
    'modules/orders/AddCustomerOrder.jsx',
    'modules/orders/AddSupplierOrder.jsx',
    'modules/accounts/BuyerAccountDetail.jsx',
    'modules/accounts/SupplierAccountDetail.jsx',
    'modules/priceList/PriceList.jsx',
  ];
  for (const page of pages) {
    const src = fs.readFileSync(path.join(root, page), 'utf8');
    assert.match(src, /usePdfActions\(\)/, `${page} should use usePdfActions()`);
    assert.match(src, /pdf\.modalProps/, `${page} should render the shared dialog with pdf.modalProps`);
  }
});
