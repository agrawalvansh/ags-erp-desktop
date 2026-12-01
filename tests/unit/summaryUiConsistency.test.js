// Invoice and Quick Sale must show their money summary and output preferences with the SAME shared components, so the
// two screens cannot drift apart again (they did: different number grouping, a red Round Off, a different look).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = (f) => fs.readFileSync(path.join(__dirname, '..', '..', 'src', f), 'utf8');
const PAGES = ['modules/invoice/Invoice.jsx', 'modules/quick-sales/CreateQuickSales.jsx'];

test('Invoice and Quick Sale use the shared summary and output-preferences components', () => {
  for (const page of PAGES) {
    const s = src(page);
    assert.match(s, /<CalculationSummary>/, `${page}: Calculation Summary must be the shared card`);
    assert.match(s, /<GrandTotalRow>/, `${page}: Grand Total must be the shared row`);
    assert.match(s, /<OutputPreferences /, `${page}: Output Preferences must be the shared card`);
    assert.match(s, /formatExact\(total\)/, `${page}: the subtotal is shown with digit grouping (never "1050000")`);
  }
});

test('Round Off is a neutral figure (grey, signed), never red', () => {
  for (const page of PAGES) {
    const s = src(page);
    assert.match(s, /<SummaryRow label="Round Off" tone="muted">/, `${page}: Round Off must use the muted tone`);
    assert.doesNotMatch(s, /text-\[#BA1A1A\] font-medium">₹ \{formatAmount\(roundOff\)\}/, `${page}: the old red Round Off is back`);
  }
});

test('colour language: money received is green, money due is red, the total is blue — defined once', () => {
  const tones = src('utils/moneyTones.js');
  assert.match(tones, /received: 'text-\[#047857\]'/);
  assert.match(tones, /due: 'text-\[#B91C1C\]'/);
  assert.match(tones, /total: 'text-\[#004AC6\]'/);
  assert.match(src('components/CalculationSummary.jsx'), /from '..\/utils\/moneyTones'/, 'the summary uses the shared tones');
  const history = src('modules/invoice/PaymentHistoryCard.jsx');
  assert.match(history, /from '..\/..\/utils\/moneyTones'/, 'the history card uses the shared tones');
  assert.match(history, /\$\{MONEY_TONES\.received\}`\}>₹\{formatWhole\(pay\.payment_amount\)\}/, 'payment amounts are green (received), not blue');
  assert.match(history, /formatDMY\(pay\.payment_date\)/, 'payment dates use the invoice date format');
  assert.match(history, /whitespace-nowrap/, 'date, type and amount never wrap');
});

test('Payment History has no "% paid" progress bar and no ✓ text glyph (a text tick comes from a different font)', () => {
  const history = src('modules/invoice/PaymentHistoryCard.jsx');
  assert.doesNotMatch(history, /progressbar|% paid|pctLabel/, 'the % paid section was removed on request');
  for (const f of ['modules/invoice/PaymentHistoryCard.jsx', 'components/CalculationSummary.jsx']) {
    assert.doesNotMatch(src(f), /[✓✔]/, `${f}: use an icon component, not a text tick`);
  }
});

test('typography: the shared money components never use extra-bold / black (the "second font" look)', () => {
  for (const f of ['components/CalculationSummary.jsx', 'components/PaymentStatusBadge.jsx', 'components/OutputPreferences.jsx', 'modules/invoice/PaymentHistoryCard.jsx']) {
    assert.doesNotMatch(src(f), /font-(extrabold|black)/, `${f}: keep weights at semibold / bold at most`);
  }
});

test('fonts are bundled with the app (offline-first), never downloaded from Google', () => {
  assert.doesNotMatch(src('index.css'), /googleapis|gstatic/, 'index.css must not download fonts');
  assert.match(src('main.jsx'), /import '@fontsource-variable\/inter'/, 'Inter is imported from the bundled package');
  assert.match(src('index.css'), /'Inter Variable'/, 'the font stack names the bundled variable font');
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8'));
  assert.ok(pkg.dependencies['@fontsource-variable/inter'], 'the font package is a dependency');
});

test('the invoice shows the saved payments through the shared Payment History card, with the form inside it', () => {
  const s = src('modules/invoice/Invoice.jsx');
  assert.match(s, /<PaymentHistoryCard/);
  assert.match(s, /<\/PaymentHistoryCard>/);
  assert.match(s, /<PaymentStatusBadge status=\{invoiceStatus\}/, 'the header status chip is the shared badge');
});
