// CHG-029: ONE invoice status rule, shared by the app (recalculateInvoiceStatus) and the migrations.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { computeInvoiceStatus, statusAfterTotalChange } = require('../../shared/invoiceTotals');

const root = path.join(__dirname, '..', '..');
const st = (grandTotal, totalPaid, extra = {}) => computeInvoiceStatus({ grandTotal, totalPaid, ...extra });

test('computeInvoiceStatus: paid / partially paid / awaiting from the LINKED payments', () => {
  assert.equal(st(1000, 1000), 'paid');
  assert.equal(st(1000, 1500), 'paid');                  // overpaid is still paid
  assert.equal(st(1000, 400), 'partially_paid');
  assert.equal(st(1000, 0), 'awaiting_payment');
  assert.equal(st(0, 0), 'paid');                        // a zero invoice owes nothing
  assert.equal(st(1000, 999.999), 'partially_paid');
  assert.equal(st(0.3, 0.1 + 0.2), 'paid');              // float noise: 0.1 + 0.2 is 0.30000000000000004
  assert.equal(st(100.4, 100.4), 'paid');
});

test('computeInvoiceStatus: overdue only with reminders ON, due days > 0 and a due date in the past', () => {
  const base = { reminderEnabled: true, paymentDueDays: 10, invoiceDate: '2026-11-01' };
  assert.equal(st(1000, 0, { ...base, today: new Date('2026-11-20T12:00:00') }), 'overdue');          // 11-11 is past
  assert.equal(st(1000, 0, { ...base, today: new Date('2026-11-11T12:00:00') }), 'awaiting_payment'); // due today is not late yet
  assert.equal(st(1000, 0, { ...base, today: new Date('2026-11-05T12:00:00') }), 'awaiting_payment');
  assert.equal(st(1000, 0, { ...base, reminderEnabled: false, today: new Date('2026-12-30') }), 'awaiting_payment');
  assert.equal(st(1000, 0, { ...base, paymentDueDays: 0, today: new Date('2026-12-30') }), 'awaiting_payment');
  assert.equal(st(1000, 100, { ...base, today: new Date('2026-12-30') }), 'partially_paid');          // a part payment is never "overdue" here
  assert.equal(st(1000, 1000, { ...base, today: new Date('2026-12-30') }), 'paid');
});

test('statusAfterTotalChange (migrations) = the same rule, and a stored overdue stays overdue', () => {
  assert.equal(statusAfterTotalChange({ grandTotal: 1000, totalPaid: 1000, currentStatus: 'awaiting_payment' }), 'paid');
  assert.equal(statusAfterTotalChange({ grandTotal: 1000, totalPaid: 10, currentStatus: 'awaiting_payment' }), 'partially_paid');
  assert.equal(statusAfterTotalChange({ grandTotal: 1000, totalPaid: 0, currentStatus: 'overdue' }), 'overdue');
  assert.equal(statusAfterTotalChange({ grandTotal: 1000, totalPaid: 0, currentStatus: 'paid' }), 'awaiting_payment');
});

test('the app has no second copy of the rule: recalculateInvoiceStatus uses computeInvoiceStatus', () => {
  const src = fs.readFileSync(path.join(root, 'ipcHandlers.js'), 'utf8');
  const fn = src.slice(src.indexOf('function recalculateInvoiceStatus'), src.indexOf('// Products CRUD'));
  assert.ok(/computeInvoiceStatus\(/.test(fn), 'recalculateInvoiceStatus must call computeInvoiceStatus');
  assert.ok(!/status = '(paid|partially_paid|overdue|awaiting_payment)'/.test(fn), 'no inline status rule may be left in recalculateInvoiceStatus');
  const mig = fs.readFileSync(path.join(root, 'shared/prodAlignment.js'), 'utf8');
  assert.ok(/computeInvoiceStatus\(/.test(mig), 'the v5 migration must use the same function');
});
