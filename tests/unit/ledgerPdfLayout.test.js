// The customer ledger PDF has two tables side by side. They must START AT THE SAME HEIGHT on page 1 and
// on every continuation page, and the balance line must be on the LAST page (regression test for the
// "Payments table starts on page 2 at a different height" bug).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const esbuild = require('esbuild');

const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ags-ledger-')), 'ledger.cjs');
esbuild.buildSync({
  entryPoints: [path.join(__dirname, '..', '..', 'src', 'modules', 'accounts', 'generateLedgerPDF.js')],
  bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'error',
});
const { generateLedgerPDF, SUPPLIER_LABELS } = require(out);

const build = (nMaal, nJama, extra = {}) => generateLedgerPDF({
  buyer: { name: 'Vansh Agrawal', mobile: '9999999999', address: 'Somewhere' }, slug: 'AGS-C-2',
  fromDate: '', toDate: '', fileDate: '2026-11-01', formatDate: (d) => d, grandTotal: 1234, paper: 'A4', // these tests are about the A4 landscape layout; A5 is in paperLayouts.test.js
  maalTotal: nMaal * 100, jamaTotal: nJama * 100,
  maalData: Array.from({ length: nMaal }, (_, i) => ({ maalDate: '2026-01-01', maalInvoiceNumber: `E-${i}`, maalAmount: 100 })),
  jamaData: Array.from({ length: nJama }, () => ({ jamaDate: '2026-01-01', jamaTxnType: 'Cash', jamaAmount: 100 })),
  ...extra,
});

// Parse the (uncompressed) jsPDF output into per-page text runs with their height from the top (mm)
function pages(res) {
  const raw = Buffer.from(res.pdfBase64, 'base64').toString('latin1');
  const streams = [...raw.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => m[1]);
  return streams.map((txt) => [...txt.matchAll(/([\d.]+) ([\d.]+) Td\s*\n?\((.*?)\) Tj/g)]
    .map((m) => ({ x: +m[1], y: +(210 - (+m[2]) / (72 / 25.4)).toFixed(1), t: m[3] })));
}
const ys = (runs, text) => runs.filter((r) => r.t === text).map((r) => r.y);

test('page 1 holds BOTH tables at the same height, whatever the lengths (Vansh case: 21 sales / 11 payments)', () => {
  const p = pages(build(21, 11));
  assert.equal(ys(p[0], 'Invoice').length, 1, 'Sales header on page 1');
  assert.equal(ys(p[0], 'Type').length, 1, 'Payments header on page 1');
  assert.deepEqual(ys(p[0], 'Invoice'), ys(p[0], 'Type'), 'same start height on page 1');
  assert.deepEqual(ys(p[0], 'Sales'), ys(p[0], 'Payments'), 'same heading height on page 1');
});

test('continuation pages: both tables restart at the same height', () => {
  for (const [a, b] of [[21, 11], [21, 30], [60, 20], [20, 60], [90, 90]]) {
    const p = pages(build(a, b));
    p.forEach((runs, i) => {
      const inv = ys(runs, 'Invoice'), typ = ys(runs, 'Type');
      if (inv.length && typ.length) assert.deepEqual(inv, typ, `${a}/${b} page ${i + 1}: headers at different heights`);
    });
    // both header rows exist on page 1 and, for the longer table, on later pages
    assert.equal(ys(p[0], 'Invoice').length + ys(p[0], 'Type').length, 2, `${a}/${b} page 1 has both headers`);
  }
});

test('every row of both tables is printed, totals and balance on the last page', () => {
  const res = build(60, 20);
  const p = pages(res); const all = p.flat();
  assert.equal(all.filter((r) => /^E-\d+$/.test(r.t)).length, 60);
  assert.equal(all.filter((r) => r.t === 'Cash').length, 20);
  const last = p[p.length - 1];
  assert.ok(last.some((r) => /^Balance Receivable: 1,234$/.test(r.t)), 'balance on the last page');
  assert.ok(all.some((r) => r.t === '6,000') && all.some((r) => r.t === '2,000'), 'both totals present');
  assert.equal(all.filter((r) => /^Balance /.test(r.t)).length, 1, 'balance printed once');
});

test('short ledger fits on one page; no decimals; clear balance label', () => {
  const res = build(3, 2, { grandTotal: 0 });
  const p = pages(res);
  assert.equal(p.length, 1);
  assert.ok(p[0].some((r) => r.t === 'Balance Clear: 0'));
  assert.equal(p.flat().filter((r) => /\d\.\d\d$/.test(r.t)).length, 0);
});

test('"(continued)" labels sit above the table on continuation pages, at the same height', () => {
  const p = pages(build(60, 60));
  p.slice(1).forEach((runs) => {
    assert.deepEqual(ys(runs, 'Sales (continued)'), ys(runs, 'Payments (continued)'));
  });
  assert.equal(ys(p[0], 'Sales (continued)').length, 0);
});

// ── Supplier ledger: same layout, supplier wording, the supplier's own number format (decimals kept) ──
const supplierFmt = (n) => (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const buildSupplier = (nMaal, nJama, extra = {}) => build(nMaal, nJama, {
  buyer: { name: 'Ramesh Traders', mobile: '8888888888', address: 'Market Road' }, slug: 'AGS-S-1',
  labels: SUPPLIER_LABELS, formatAmount: supplierFmt, grandTotal: 1234.5,
  maalData: Array.from({ length: nMaal }, (_, i) => ({ maalDate: '2026-01-01', maalInvoiceNumber: `P-${i}`, maalAmount: 100.25 })),
  maalTotal: nMaal * 100.25, jamaTotal: nJama * 100,
  ...extra,
});

test('supplier ledger: Purchases and Payments start at the same height on page 1 and on every continuation page', () => {
  for (const [a, b] of [[21, 11], [21, 30], [60, 20], [20, 60], [90, 90]]) {
    const p = pages(buildSupplier(a, b));
    assert.deepEqual(ys(p[0], 'Purchases'), ys(p[0], 'Payments'), `${a}/${b} headings on page 1`);
    assert.deepEqual(ys(p[0], 'Invoice'), ys(p[0], 'Type'), `${a}/${b} header rows on page 1`);
    assert.equal(ys(p[0], 'Invoice').length + ys(p[0], 'Type').length, 2, `${a}/${b} both tables on page 1`);
    p.forEach((runs, i) => {
      const inv = ys(runs, 'Invoice'), typ = ys(runs, 'Type');
      if (inv.length && typ.length) assert.deepEqual(inv, typ, `${a}/${b} page ${i + 1}`);
    });
  }
});

test('supplier ledger: supplier wording, every row printed, balance once on the last page, decimals kept', () => {
  const p = pages(buildSupplier(60, 20)); const all = p.flat();
  assert.ok(all.some((r) => r.t === 'Supplier Ledger') && all.some((r) => r.t === 'Supplier: Ramesh Traders'));
  assert.equal(all.filter((r) => /^P-\d+$/.test(r.t)).length, 60);
  assert.equal(all.filter((r) => r.t === 'Cash').length, 20);
  assert.ok(p[p.length - 1].some((r) => r.t === 'Balance Payable: 1,234.5'), 'balance payable (with its decimal) on the last page');
  assert.equal(all.filter((r) => /^Balance /.test(r.t)).length, 1);
  assert.ok(all.some((r) => r.t === '100.25'), 'supplier row amounts keep their paise');
  assert.ok(all.some((r) => r.t === '6,015'), 'purchases total');
});

test('supplier ledger: "(continued)" labels use the supplier wording at equal height', () => {
  const p = pages(buildSupplier(60, 60));
  p.slice(1).forEach((runs) => assert.deepEqual(ys(runs, 'Purchases (continued)'), ys(runs, 'Payments (continued)')));
  assert.equal(p.flat().filter((r) => r.t === 'Sales (continued)').length, 0);
});

test('customer ledger wording and whole-rupee format are unchanged by the options', () => {
  const all = pages(build(3, 2)).flat();
  assert.ok(all.some((r) => r.t === 'Customer Ledger') && all.some((r) => r.t === 'Sales') && all.some((r) => r.t === 'Balance Receivable: 1,234'));
  assert.equal(all.filter((r) => r.t === 'Purchases' || r.t === 'Balance Payable').length, 0);
});

// ── Negative balance: the other side has paid MORE than was billed (e.g. -533). Never "Balance Clear: 533". ──
test('customer ledger: negative balance keeps its minus sign and says advance received', () => {
  const all = pages(build(3, 2, { grandTotal: -533 })).flat();
  assert.ok(all.some((r) => r.t === 'Balance Receivable: -533'), 'signed figure, same digits as the screen');
  assert.ok(all.some((r) => /advance received/.test(r.t)));
  assert.equal(all.filter((r) => /^Balance Clear/.test(r.t)).length, 0, 'not reported as clear');
});

test('supplier ledger: negative balance keeps its minus sign and says advance paid (with paise as before)', () => {
  const a = pages(buildSupplier(3, 2, { grandTotal: -533 })).flat();
  assert.ok(a.some((r) => r.t === 'Balance Payable: -533'));
  assert.ok(a.some((r) => /advance paid/.test(r.t)));
  assert.equal(a.filter((r) => /^Balance Clear/.test(r.t)).length, 0);
  const b = pages(buildSupplier(3, 2, { grandTotal: -533.5 })).flat();
  assert.ok(b.some((r) => r.t === 'Balance Payable: -533.5'));
});

test('balance line: positive and zero are unchanged; a negative that rounds to zero is "clear"', () => {
  const pos = pages(build(3, 2, { grandTotal: 1234 })).flat();
  assert.ok(pos.some((r) => r.t === 'Balance Receivable: 1,234'));
  assert.equal(pos.filter((r) => /advance/.test(r.t)).length, 0);
  const zero = pages(build(3, 2, { grandTotal: 0 })).flat();
  assert.ok(zero.some((r) => r.t === 'Balance Clear: 0'));
  const tiny = pages(build(3, 2, { grandTotal: -0.3 })).flat();   // whole-rupee ledger shows 0, so it is clear
  assert.ok(tiny.some((r) => r.t === 'Balance Clear: 0'));
  assert.equal(tiny.filter((r) => /advance/.test(r.t)).length, 0);
});
