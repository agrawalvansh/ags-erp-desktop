// CHG-027: RATES (product prices, line rates) may carry up to 2 decimals and are shown exactly everywhere;
// amounts owed / paid stay whole rupees. Logic + guards that keep the screens from drifting back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { rateProblem, validateInvoiceMoney } = require('../../shared/invoiceTotals');

const root = path.join(__dirname, '..', '..');
const esm = (rel) => import(pathToFileURL(path.join(root, rel)).href);
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('rateProblem: up to 2 decimals, never negative, garbage refused, empty is "no rate"', () => {
  for (const ok of [0, 1, 4.5, 12.25, '4.50', '0.05', 100000, 0.1 + 0.2 - 0.2, '', null, undefined]) assert.equal(rateProblem(ok), null, String(ok));
  assert.match(rateProblem(4.555), /at most 2 decimals/);
  assert.match(rateProblem('0.001'), /at most 2 decimals/);
  assert.match(rateProblem(-1), /negative/);
  assert.match(rateProblem('abc'), /number/);
  assert.match(rateProblem(NaN), /number/);
});

test('validateInvoiceMoney: a rate with paise is accepted, a third decimal is refused', () => {
  const item = (rate) => ({ product_code: 'p', quantity: 100, selling_price: rate });
  assert.equal(validateInvoiceMoney({ items: [item(4.5)] }), null);
  assert.equal(validateInvoiceMoney({ items: [item('12.25')] }), null);
  assert.match(validateInvoiceMoney({ items: [item(4.555)] }), /Item 1: rate can have at most 2 decimals/);
  assert.match(validateInvoiceMoney({ items: [item(-4.5)] }), /never negative/);
});

test('isAllowedRateText / nextRateText: what may be typed in a rate box', async () => {
  const { isAllowedRateText, nextRateText } = await esm('src/utils/rateInput.js');
  for (const ok of ['', '4', '4.', '4.5', '4.50', '.5', '0.05', '100000', '12.25']) assert.equal(isAllowedRateText(ok), true, ok);
  for (const bad of ['4.555', '-3', '+3', '1e5', '4,5', 'abc', '4..5', '4.5.1', ' 4', '4 ']) assert.equal(isAllowedRateText(bad), false, bad);
  assert.equal(isAllowedRateText(undefined), false);
  assert.equal(nextRateText('4.5', '4.55'), '4.55');
  assert.equal(nextRateText('4.55', '4.555'), '4.55');   // a third decimal is ignored
  assert.equal(nextRateText('12', '-12'), '12');         // a pasted minus sign is ignored
});

test('formatRate / formatRateRupees: exact, never rounded, Indian grouping', async () => {
  const { formatRate, formatRateRupees } = await esm('src/utils/formatMoney.js');
  assert.equal(formatRate(4.5), '4.50');
  assert.equal(formatRate(12), '12');
  assert.equal(formatRate(17.5), '17.50');
  assert.equal(formatRate(1234.25), '1,234.25');
  assert.equal(formatRate(100000), '1,00,000');
  assert.equal(formatRate(0.05), '0.05');
  assert.equal(formatRate(null), '0');
  assert.equal(formatRate('abc'), '0');
  assert.equal(formatRateRupees(4.5), '₹4.50');
  assert.equal(formatRateRupees(12), '₹12');
});

// ── guards: the screens must keep using the rate box and the exact formatter ─────────────────────────────────────
const RATE_BOXES = [
  ['src/modules/priceList/AddPriceListProduct.jsx', /<RateInput id="addpriceli-cost-price-optional"/],
  ['src/modules/priceList/AddPriceListProduct.jsx', /<RateInput id="addpriceli-selling-price"/],
  ['src/modules/invoice/Invoice.jsx', /<RateInput\s+ref=\{rateInputRef\}/],
  ['src/modules/quick-sales/CreateQuickSales.jsx', /<RateInput\s+value=\{newItem\.sellingPrice\}/],
  ['src/modules/orders/AddCustomerOrder.jsx', /<RateInput\s+id="co-rate"/],
  ['src/modules/orders/AddSupplierOrder.jsx', /<RateInput\s+id="so-rate"/],
];
for (const [file, re] of RATE_BOXES) {
  test(`rate box uses RateInput: ${file} ${re.source.slice(0, 40)}`, () => assert.ok(re.test(read(file)), `${file}: the rate box must be a <RateInput>`));
}

test('rates are never rounded on screens or PDFs', () => {
  const noRound = [
    ['src/modules/priceList/PriceList.jsx', [/formatRupees\(/, /formatWhole\(/]],
    ['src/modules/priceList/AddPriceListProduct.jsx', [/formatRupees\(/, /formatWhole\(/]],
    ['src/modules/priceList/generatePriceListPDF.js', [/formatIndian\(item\.(cost|selling)Price/]],
    ['src/modules/invoice/Invoice.jsx', [/formatWhole\(p\.selling_price/]],
    ['src/modules/quick-sales/CreateQuickSales.jsx', [/formatWhole\(p\.selling_price/, /Number\.isInteger\(Number\(newItem\.sellingPrice\)\)/]],
    ['src/modules/orders/AddCustomerOrder.jsx', [/formatWhole\(p\.selling_price/, /formatWhole\(item\.sellingPrice/, /!Number\.isInteger\(rate\)/]],
    ['src/modules/orders/AddSupplierOrder.jsx', [/formatWhole\(item\.costPrice/, /!Number\.isInteger\(rate\)/]],
    ['src/modules/orders/generateOrderPDF.js', [/return formatWhole\(n\);\s*\n\s*\};\s*\n\s*\n\s*const tableRows/]],
  ];
  for (const [file, patterns] of noRound) {
    const src = read(file);
    for (const re of patterns) assert.ok(!re.test(src), `${file} still rounds a rate / demands whole rupees: ${re}`);
  }
  assert.ok(/formatRate\(n\)/.test(read('src/modules/orders/generateOrderPDF.js')), 'order PDF must print the price with formatRate');
  assert.ok(/formatRate\(item\.costPrice\)/.test(read('src/modules/priceList/generatePriceListPDF.js')), 'price-list PDF must print the cost price with formatRate');
});

test('amounts owed / paid are still whole-rupee boxes (payments, ledger entries, advances, charges)', () => {
  assert.ok(/<WholeNumberInput[^>]*id="addaccount-amount"/.test(read('src/modules/accounts/AddAccountEntry.jsx')));
  assert.ok(/<WholeNumberInput[^>]*id="co-payment"/.test(read('src/modules/orders/AddCustomerOrder.jsx')));
  assert.ok(/<WholeNumberInput[^>]*id="so-payment"/.test(read('src/modules/orders/AddSupplierOrder.jsx')));
});
