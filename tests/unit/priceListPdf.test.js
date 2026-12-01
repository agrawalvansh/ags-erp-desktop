// The price-list PDF must contain EVERY product it is given (not one page worth) and print whole rupees.
// The generator is an ES module with extension-less imports (Vite style), so it is bundled with esbuild
// (already installed as a Vite dependency) into a temp CommonJS file first.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const esbuild = require('esbuild');

const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ags-pdf-')), 'pricepdf.cjs');
esbuild.buildSync({
  entryPoints: [path.join(__dirname, '..', '..', 'src', 'modules', 'priceList', 'generatePriceListPDF.js')],
  bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'error',
});
const { generatePriceListPDF } = require(out);

const make = (n) => Array.from({ length: n }, (_, i) => ({
  productName: `Product ${String(i + 1).padStart(3, '0')}`, code: `p${i}`, size: `${i % 7} No`,
  costPrice: i % 3 === 0 ? 0 : 50 + i, sellingPrice: 100 + i, packingType: 'Pc', updatedAt: '2026-10-01T10:00:00Z',
}));
const textRuns = (res) => [...Buffer.from(res.pdfBase64, 'base64').toString('latin1').matchAll(/\((.*?)\) Tj/g)].map((m) => m[1]);

test('PDF holds all 213 products across pages, first and last included', () => {
  const t = textRuns(generatePriceListPDF({ products: make(213), includeCostPrice: true }));
  assert.ok(t.includes('Product 001'));
  assert.ok(t.includes('Product 213'));
  assert.ok(t.includes('Total Products: 213'));
  assert.equal(t.filter((x) => /^Product \d{3}$/.test(x)).length, 213);
});

test('PDF prints whole rupees: no decimals in cost or selling price', () => {
  const t = textRuns(generatePriceListPDF({ products: make(30), includeCostPrice: true }));
  assert.equal(t.filter((x) => /\.\d/.test(x) && !/\//.test(x)).length, 0);
  assert.ok(t.includes('100') && t.includes('129'));
});

test('cost column only when asked', () => {
  const without = textRuns(generatePriceListPDF({ products: make(5), includeCostPrice: false }));
  assert.ok(!without.includes('Cost Price'));
  const withCost = textRuns(generatePriceListPDF({ products: make(5), includeCostPrice: true }));
  assert.ok(withCost.includes('Cost Price'));
});

test('single product and empty-ish values do not crash', () => {
  const t = textRuns(generatePriceListPDF({ products: [{ productName: 'Solo', code: 's', costPrice: null, sellingPrice: 10 }], includeCostPrice: true }));
  assert.ok(t.includes('Solo') && t.includes('Total Products: 1'));
});
