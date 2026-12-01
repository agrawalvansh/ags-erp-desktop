// Guard for the "whole rupees only" rule: the screens below must not format money with decimals again.
// (Quantity formatting uses up to 3 decimals on purpose and is not matched by these patterns.)
// Add a file to GUARDED when its whole-rupee change (CHG-xxx) is done.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const GUARDED = [
  // CHG-004 / 005 / 006 — Price List
  'src/modules/priceList/PriceList.jsx',
  'src/modules/priceList/AddPriceListProduct.jsx',
  'src/modules/priceList/generatePriceListPDF.js',
  // CHG-009 — customer ledger (supplier ledger is intentionally NOT guarded)
  'src/modules/accounts/BuyerAccountDetail.jsx',
  'src/modules/accounts/AddAccountEntry.jsx',
  // CHG-011 — Quick Sales
  'src/modules/quick-sales/CreateQuickSales.jsx',
  'src/modules/quick-sales/ListQuickSales.jsx',
  'src/modules/quick-sales/generateQuickSalePDF.js',
  // CHG-012 — Orders (customer + supplier)
  'src/modules/orders/AddCustomerOrder.jsx',
  'src/modules/orders/AddSupplierOrder.jsx',
  'src/modules/orders/generateOrderPDF.js',
];
const FORBIDDEN = [
  [/toFixed\(2\)/, 'toFixed(2)'],
  [/minimumFractionDigits:\s*2/, 'minimumFractionDigits: 2'],
  [/maximumFractionDigits:\s*2/, 'maximumFractionDigits: 2'],
  [/step="0\.01"/, 'step="0.01"'],
  [/placeholder="[^"]*0\.00/, 'placeholder "0.00"'],
];

for (const file of GUARDED) {
  test(`no decimal money formatting in ${file}`, () => {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    const hits = FORBIDDEN.filter(([re]) => re.test(src)).map(([, name]) => name);
    assert.deepEqual(hits, [], `${file} contains: ${hits.join(', ')}`);
  });
}
