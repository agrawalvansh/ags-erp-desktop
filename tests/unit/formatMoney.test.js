// formatMoney.js is an ES module (used by the Vite build) — load it with a dynamic import.
const test = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

const load = () => import(pathToFileURL(path.join(__dirname, '..', '..', 'src', 'utils', 'formatMoney.js')).href);

test('formatWhole: whole rupees, Indian grouping, never decimals', async () => {
  const { formatWhole } = await load();
  assert.equal(formatWhole(0), '0');
  assert.equal(formatWhole(1578), '1,578');
  assert.equal(formatWhole(1234567), '12,34,567');
  assert.equal(formatWhole(32020.8), '32,021');
  assert.equal(formatWhole(2576.4), '2,576');
  assert.equal(formatWhole('100'), '100');
  assert.equal(formatWhole(null), '0');
  assert.equal(formatWhole(undefined), '0');
  assert.equal(formatWhole('abc'), '0');
});

test('formatRupees: symbol + whole rupees, negative-safe', async () => {
  const { formatRupees } = await load();
  assert.equal(formatRupees(1578), '₹1,578');
  assert.equal(formatRupees(0), '₹0');
  assert.equal(formatRupees(-45), '-₹45');
  assert.equal(formatRupees(99.6), '₹100');
});

test('formatExact keeps decimals (up to 3) and the Indian digit grouping', async () => {
  const { formatExact } = await load();
  assert.equal(formatExact(1050000), '10,50,000');
  assert.equal(formatExact(412.5), '412.5');
  assert.equal(formatExact(1234.125), '1,234.125');
  assert.equal(formatExact(5.5), '5.5');
  assert.equal(formatExact(-0.5), '-0.5');
  assert.equal(formatExact(0), '0');
  assert.equal(formatExact(-0), '0');
  assert.equal(formatExact(NaN), '0');
  assert.equal(formatExact('abc'), '0');
});

test('plainNumberText fills an input box the way a person types it (no trailing .000)', async () => {
  const { plainNumberText } = await load();
  assert.equal(plainNumberText('1.000'), '1');
  assert.equal(plainNumberText('2.500'), '2.5');
  assert.equal(plainNumberText('0.125'), '0.125');
  assert.equal(plainNumberText(4.5), '4.5');
  assert.equal(plainNumberText('100'), '100');
  assert.equal(plainNumberText(''), '');
  assert.equal(plainNumberText('abc'), '');
  assert.equal(plainNumberText(null), '');
});

test('editing a line loads Qty and Rate as plain numbers on the Invoice and Quick Sale pages (source guard)', async () => {
  const fs = require('node:fs'); const path = require('node:path');
  for (const f of ['src/modules/invoice/Invoice.jsx', 'src/modules/quick-sales/CreateQuickSales.jsx']) {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8');
    const h = src.slice(src.indexOf('const handleEditItem'), src.indexOf('const handleDeleteItem'));
    assert.match(h, /quantity: plainNumberText\(item\.quantity\)/, f + ': Qty');
    assert.match(h, /sellingPrice: plainNumberText\(item\.sellingPrice\)/, f + ': Rate');
  }
});
