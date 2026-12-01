// CHG-026 guard: a customer ledger row must never be found by its NUMBER alone.
// Numbers are not unique on real data ("123" is used by 9 customers; "E-37" is both an invoice of one customer and
// a manual entry of another), so every statement that filters customer_maal_account by maal_invoice_no = ?
// must also say WHICH customer. Manual entries are addressed by row id.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const FILES = ['ipcHandlers.js', 'main.cjs', ...fs.readdirSync(path.join(root, 'shared')).filter((f) => f.endsWith('.js')).map((f) => `shared/${f}`)];

// every SQL string literal handed to db.prepare(...)
const sqlOf = (src) => [...src.matchAll(/prepare\(\s*(`[^`]*`|'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")\s*\)/g)].map((m) => m[1]);
// only the WHERE part counts ("SET maal_invoice_no = ?" is an assignment, not a lookup)
const whereOf = (sql) => sql.split(/\bWHERE\b/i).slice(1).join(' ');
// customer AND supplier ledgers: both must say whose row it is (supplier bill numbers repeat too)
const byNumberOnly = (sql) => /(customer|supplier)_maal_account/.test(sql) && /maal_invoice_no\s*=\s*\?/.test(whereOf(sql)) && !/(customer|supplier)_id\s*=\s*\?/.test(whereOf(sql));
const offenders = (file) => sqlOf(fs.readFileSync(path.join(root, file), 'utf8')).filter(byNumberOnly).map((s) => s.replace(/\s+/g, ' ').trim().slice(0, 140));

test('no SQL finds a customer ledger row by number without the customer', () => {
  for (const file of FILES) {
    assert.deepEqual(offenders(file), [], `${file}: ledger row looked up by maal_invoice_no without customer_id`);
  }
});

test('the guard itself detects the bad pattern and accepts the good one', () => {
  assert.equal(byNumberOnly('DELETE FROM customer_maal_account WHERE maal_invoice_no = ?'), true);
  assert.equal(byNumberOnly('DELETE FROM customer_maal_account WHERE maal_invoice_no = ? AND customer_id = ?'), false);
  assert.equal(byNumberOnly('UPDATE supplier_maal_account SET maal_amount = 1 WHERE maal_invoice_no = ?'), true);
  assert.equal(byNumberOnly('DELETE FROM supplier_maal_account WHERE maal_invoice_no = ? AND supplier_id = ?'), false);
  assert.equal(byNumberOnly('UPDATE customer_maal_account SET maal_invoice_no = ?, maal_amount = ? WHERE id = ?'), false);
  assert.equal(byNumberOnly('SELECT id FROM customer_maal_account WHERE (maal_invoice_no = ?)'), true);
});

test('manual ledger entries are never deleted or changed by number in the handlers', () => {
  const src = fs.readFileSync(path.join(root, 'ipcHandlers.js'), 'utf8');
  assert.ok(!/DELETE FROM invoice_items WHERE invoice_id = \?'\)\.run\(invoice_id\);\s*const res = db\.prepare\('DELETE FROM customer_maal_account WHERE maal_invoice_no/.test(src),
    'customers:maalDelete must not delete invoice lines by number');
  // the UI must send row ids for manual entries
  const ui = fs.readFileSync(path.join(root, 'src/modules/accounts/BuyerAccountDetail.jsx'), 'utf8');
  assert.ok(!/customers:maalDelete', row\.invoiceId/.test(ui), 'BuyerAccountDetail must delete manual entries by ledger row id');
  assert.ok(!/edit\/maal\/\$\{row\.invoiceId\}/.test(ui), 'BuyerAccountDetail must open manual entries by ledger row id');
});

test('supplier ledger: nothing is deleted or opened by bill number any more', () => {
  const src = fs.readFileSync(path.join(root, 'ipcHandlers.js'), 'utf8');
  assert.ok(!/maalInvoiceNos/.test(src), 'suppliers:bulkDeleteEntries must not delete by bill number');
  for (const f of ['SupplierAccountDetail.jsx', 'AddSupplierAccountEntry.jsx']) {
    const ui = fs.readFileSync(path.join(root, 'src/modules/accounts', f), 'utf8');
    assert.ok(!/maalInvoiceNos/.test(ui), `${f} must not send bill numbers for deletion`);
    assert.ok(!/maalDbId \|\| row\.maalInvoiceNumber/.test(ui), `${f}: no fallback from row id to bill number`);
  }
});

test('database triggers are defined in ONE file and re-created on every start', () => {
  const guards = fs.readFileSync(path.join(root, 'shared/ledgerGuards.js'), 'utf8');
  assert.ok(!/CREATE TRIGGER IF NOT EXISTS/i.test(guards), 'IF NOT EXISTS would keep an old definition forever');
  assert.ok(/DROP TRIGGER IF EXISTS/.test(guards));
  const dbjs = fs.readFileSync(path.join(root, 'db.js'), 'utf8');
  assert.ok(/installLedgerGuards\(db\)/.test(dbjs), 'db.js must install the guards at every start');
  assert.ok(!/CREATE TRIGGER/i.test(dbjs), 'no trigger may be defined inline in db.js');
});
