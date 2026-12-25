// Ad-hoc invoice lines (2.8.0): the backend rules for the line data (shared/invoiceLineMeta.js).
// The database half (storing / reading / the v7 rebuild) is tests/integration/chg038-qs-to-invoice.cjs and chg035-v7-startup.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { LIMITS, cleanLineMeta, checkInvoiceLines } = require('../../shared/invoiceLineMeta');

test('a normal line stores nothing in the ad-hoc columns, whatever the request carries', () => {
  assert.deepEqual(cleanLineMeta({ product_code: 'a', product_name: 'Leftover', product_size: '1', packing_type: 'Kg' }), { is_temporary: 0, product_name: '', product_size: '', packing_type: '' });
  assert.deepEqual(cleanLineMeta({ is_temporary: 0, product_name: 'x' }).is_temporary, 0);
  assert.deepEqual(cleanLineMeta(undefined), { is_temporary: 0, product_name: '', product_size: '', packing_type: '' });
});

test('an ad-hoc line keeps its text, trimmed, collapsed and capped — hyphens and slashes survive', () => {
  const m = cleanLineMeta({ is_temporary: 1, product_name: '  Brass   Chandan Wati - Plates L/W \n', product_size: ' Mix ', packing_type: ' Pc ' });
  assert.deepEqual(m, { is_temporary: 1, product_name: 'Brass Chandan Wati - Plates L/W', product_size: 'Mix', packing_type: 'Pc' });
  const long = cleanLineMeta({ is_temporary: true, product_name: 'N'.repeat(500), product_size: 'S'.repeat(500), packing_type: 'P'.repeat(500) });
  assert.deepEqual([long.product_name.length, long.product_size.length, long.packing_type.length], [LIMITS.name, LIMITS.size, LIMITS.packing]);
  assert.equal(cleanLineMeta({ is_temporary: 1, product_name: 5 }).product_name, '', 'a non-string is treated as empty');
});

test('checkInvoiceLines: a normal line must name an existing product (a deleted one counts), an ad-hoc line must have a name', () => {
  const exists = (c) => ['rice', 'deleted-one'].includes(c);
  const ok = checkInvoiceLines([{ product_code: 'rice' }, { product_code: 'deleted-one' }, { product_code: 'whatever', is_temporary: 1, product_name: 'Soap' }], exists);
  assert.equal(ok.error, undefined); assert.deepEqual(ok.metas.map((m) => m.is_temporary), [0, 0, 1]);
  assert.match(checkInvoiceLines([{ product_code: 'rice' }, { product_code: 'ghost' }], exists).error, /Item 2: product "ghost" is not in the Price List/);
  assert.match(checkInvoiceLines([{ product_code: 'x', is_temporary: 1, product_name: '   ' }], exists).error, /Item 1: a hand-typed item needs a name/);
});

test('an ad-hoc line is allowed even when its code equals a Price List code (the flag wins; the join is ignored for it)', () => {
  assert.equal(checkInvoiceLines([{ product_code: 'rice', is_temporary: 1, product_name: 'Rice special' }], () => true).error, undefined);
});
