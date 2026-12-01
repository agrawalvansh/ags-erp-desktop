// Run: npm test   (node --test tests/unit)
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  toMilli, roundToWhole, lineAmount, calcInvoiceTotals, validateInvoiceMoney, formatAmount, statusAfterTotalChange,
} = require('../../shared/invoiceTotals');

const item = (quantity, selling_price) => ({ product_code: 'p', quantity, selling_price });

test('toMilli removes binary noise', () => {
  assert.equal(toMilli(12.505), 12505);   // 12.505*1000 = 12504.999999999998 in JS
  assert.equal(toMilli(0.1 + 0.2), 300);
  assert.equal(toMilli('99.99'), 99990);
  assert.ok(Number.isNaN(toMilli('abc')));
  assert.ok(Number.isNaN(toMilli(Infinity)));
});

test('line amount is kept to 3 decimals (exact), half-up', () => {
  assert.equal(lineAmount(3, 1.1), 3.3);          // 3 * 1.1 = 3.3000000000000003 in float
  assert.equal(lineAmount(0.125, 10), 1.25);
  assert.equal(lineAmount(0.125, 10.5), 1.313);   // 1.3125 -> 1.313
  assert.equal(lineAmount(2.5, 3.333), 8.333);    // 8.3325 -> 8.333
  assert.equal(lineAmount(1.234, 1.234), 1.523);  // 1.522756 -> 1.523
  assert.equal(lineAmount(1, 12.5), 12.5);
});

test('grand total: the ONE rounding — .500 rounds up, .499 down', () => {
  assert.equal(calcInvoiceTotals({ items: [item(1, 12435.5)] }).grandTotal, 12436);
  assert.equal(calcInvoiceTotals({ items: [item(1, 12435.499)] }).grandTotal, 12435);
  assert.equal(calcInvoiceTotals({ items: [item(1, 2576.4)] }).grandTotal, 2576);
  assert.equal(calcInvoiceTotals({ items: [item(1, 0.5)] }).grandTotal, 1);
  assert.equal(calcInvoiceTotals({ items: [item(1, 0.499)] }).grandTotal, 0);
});

test('round off is grand total minus subtotal', () => {
  const t = calcInvoiceTotals({ items: [item(1, 12435.5)] });
  assert.equal(t.subtotal, 12435.5);
  assert.equal(t.roundOff, 0.5);
  const d = calcInvoiceTotals({ items: [item(1, 2576.4)] });
  assert.equal(d.roundOff, -0.4);
});

test('lines are NOT rounded to the rupee individually (round once)', () => {
  // 3 lines of 0.4 each: per-line rounding would give 0, a single final rounding gives 1 (1.2 -> 1)
  const t = calcInvoiceTotals({ items: [item(1, 0.4), item(1, 0.4), item(1, 0.4)] });
  assert.equal(t.itemsTotal, 1.2);
  assert.equal(t.grandTotal, 1);
  // 3 lines of 0.5: per-line rounding would give 3, single rounding of 1.5 gives 2
  assert.equal(calcInvoiceTotals({ items: [item(1, 0.5), item(1, 0.5), item(1, 0.5)] }).grandTotal, 2);
});

test('charges (whole rupees) are added before the single rounding', () => {
  const t = calcInvoiceTotals({ items: [item(2, 100.25)], packing: 10, freight: '5', riksha: '' });
  assert.equal(t.itemsTotal, 200.5);
  assert.equal(t.charges, 15);
  assert.equal(t.subtotal, 215.5);
  assert.equal(t.grandTotal, 216);
  assert.equal(t.roundOff, 0.5);
});

test('a decimal charge is tolerated: simply added, still one rounding', () => {
  const t = calcInvoiceTotals({ items: [item(1, 100)], packing: 10.4 });
  assert.equal(t.subtotal, 110.4);
  assert.equal(t.grandTotal, 110);
});

test('float traps never leak into totals', () => {
  const t = calcInvoiceTotals({ items: [item(3, 10.1), item(3, 1.1), item(1, 0.1), item(1, 0.2)] });
  assert.equal(t.itemsTotal, 33.9);  // 30.3 + 3.3 + 0.1 + 0.2
  assert.equal(t.grandTotal, 34);
  assert.equal(t.grandTotal % 1, 0);
});

test('accepts both selling_price and sellingPrice keys (backend vs screen)', () => {
  const a = calcInvoiceTotals({ items: [{ quantity: '2.500', selling_price: '40.000' }] });
  const b = calcInvoiceTotals({ items: [{ quantity: '2.500', sellingPrice: '40.000' }] });
  assert.deepEqual(a, b);
  assert.equal(a.grandTotal, 100);
});

test('empty invoice and zero values', () => {
  const t = calcInvoiceTotals({ items: [] });
  assert.equal(t.grandTotal, 0);
  assert.equal(t.roundOff, 0);
  assert.equal(calcInvoiceTotals({ items: [item(1, 0)] }).grandTotal, 0);
});

test('large invoice stays exact (1000 lines of 3 x 0.1, 1000 x 0.001)', () => {
  assert.equal(calcInvoiceTotals({ items: Array.from({ length: 1000 }, () => item(3, 0.1)) }).itemsTotal, 300);
  assert.equal(calcInvoiceTotals({ items: Array.from({ length: 1000 }, () => item(1, 0.001)) }).itemsTotal, 1);
});

test('very large amount', () => {
  const t = calcInvoiceTotals({ items: [item(1000, 9999.99)] });
  assert.equal(t.itemsTotal, 9999990);
  assert.equal(t.grandTotal, 9999990);
});

test('validateInvoiceMoney — never negative, never garbage', () => {
  assert.equal(validateInvoiceMoney({ items: [item(1, 5)] }), null);
  assert.match(validateInvoiceMoney({ items: [] }), /at least one item/);
  assert.match(validateInvoiceMoney({ items: [item('abc', 5)] }), /quantity/);
  assert.match(validateInvoiceMoney({ items: [item(0, 5)] }), /quantity/);
  assert.match(validateInvoiceMoney({ items: [item(-1, 5)] }), /quantity/);
  assert.match(validateInvoiceMoney({ items: [item(1, '')] }), /rate/);
  assert.match(validateInvoiceMoney({ items: [item(1, -3)] }), /never negative/);
  assert.match(validateInvoiceMoney({ items: [item(1, NaN)] }), /rate/);
  assert.match(validateInvoiceMoney({ items: [{ quantity: 1, selling_price: 5 }] }), /product/);
  assert.match(validateInvoiceMoney({ items: [item(1, 5)], packing: 'x' }), /Packing charge must be a number/);
  assert.match(validateInvoiceMoney({ items: [item(1, 5)], packing: -10 }), /Packing charge cannot be negative/);
  assert.match(validateInvoiceMoney({ items: [item(1, 5)], freight: '-1' }), /Freight charge cannot be negative/);
  assert.match(validateInvoiceMoney({ items: [item(1, 5)], riksha: -0.5 }), /Riksha charge cannot be negative/);
  assert.equal(validateInvoiceMoney({ items: [item(1, 5)], packing: '', freight: null, riksha: 0 }), null);
});

test('formatAmount: whole plain, otherwise 2-3 decimals', () => {
  assert.equal(formatAmount(100), '100');
  assert.equal(formatAmount(12.5), '12.50');
  assert.equal(formatAmount(1.255), '1.255');
  assert.equal(formatAmount(3.3), '3.30');
  assert.equal(formatAmount(-0.4), '-0.40');
  assert.equal(formatAmount(0.125), '0.125');
  assert.equal(formatAmount('abc'), '0');
});

test('statusAfterTotalChange (used only by migrations)', () => {
  const s = (grandTotal, totalPaid, currentStatus) => statusAfterTotalChange({ grandTotal, totalPaid, currentStatus });
  assert.equal(s(2576, 0, 'awaiting_payment'), 'awaiting_payment');
  assert.equal(s(2576, 0, 'overdue'), 'overdue');
  assert.equal(s(2576, 2576, 'partially_paid'), 'paid');
  assert.equal(s(2576, 2576.2, 'awaiting_payment'), 'paid');
  assert.equal(s(2576, 1000, 'awaiting_payment'), 'partially_paid');
  assert.equal(s(0, 0, 'awaiting_payment'), 'paid');
});

test('roundToWhole: half-up, noise-safe, NaN for garbage', () => {
  assert.equal(roundToWhole(2576.4), 2576);
  assert.equal(roundToWhole(32020.8), 32021);
  assert.equal(roundToWhole(30961.2), 30961);
  assert.equal(roundToWhole(0.5), 1);
  assert.equal(roundToWhole(0.499), 0);
  assert.equal(roundToWhole(12435.5), 12436);
  assert.equal(roundToWhole(32020.800000000003), 32021);   // float noise from old data
  assert.equal(roundToWhole(100), 100);
  assert.equal(roundToWhole(0), 0);
  assert.equal(roundToWhole('28961.2'), 28961);
  assert.ok(Number.isNaN(roundToWhole('abc')));
});

test('validateInvoiceMoney — quick-sale lines may have no product (requireProduct:false)', () => {
  const adhoc = { product_code: null, quantity: 2, selling_price: 10 };
  assert.match(validateInvoiceMoney({ items: [adhoc] }), /product/);
  assert.equal(validateInvoiceMoney({ items: [adhoc] }, { requireProduct: false }), null);
  // every other rule still applies
  assert.match(validateInvoiceMoney({ items: [{ ...adhoc, quantity: 0 }] }, { requireProduct: false }), /quantity/);
  assert.match(validateInvoiceMoney({ items: [{ ...adhoc, selling_price: -1 }] }, { requireProduct: false }), /never negative/);
  assert.match(validateInvoiceMoney({ items: [] }, { requireProduct: false }), /at least one item/);
});
