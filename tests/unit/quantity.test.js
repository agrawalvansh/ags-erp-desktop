// quantity.js is an ES module (used by the Vite build) — load it with a dynamic import.
const test = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

const load = () => import(pathToFileURL(path.join(__dirname, '..', '..', 'src', 'utils', 'quantity.js')).href);

test('normalizeQty keeps up to 3 decimals exactly (0.125 must not become 0.13)', async () => {
  const { normalizeQty } = await load();
  assert.equal(normalizeQty('0.125'), '0.125');
  assert.equal(normalizeQty(0.125), '0.125');
  assert.equal(normalizeQty('1.005'), '1.005');
  assert.equal(normalizeQty('0.375'), '0.375');
  assert.equal(normalizeQty(2.5), '2.5');
});

test('normalizeQty drops trailing zeros and rounds beyond 3 decimals', async () => {
  const { normalizeQty } = await load();
  assert.equal(normalizeQty('2.000'), '2');
  assert.equal(normalizeQty('1.5000'), '1.5');
  assert.equal(normalizeQty('0.1239'), '0.124');
  assert.equal(normalizeQty(10), '10');
});

test('normalizeQty never returns NaN', async () => {
  const { normalizeQty } = await load();
  assert.equal(normalizeQty('abc'), '0');
  assert.equal(normalizeQty(''), '0');
  assert.equal(normalizeQty(null), '0');
  assert.equal(normalizeQty(undefined), '0');
});
