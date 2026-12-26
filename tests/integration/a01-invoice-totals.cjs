// Integration test for finding A-01 (invoice totals) — runs INSIDE Electron's main process
// against a throw-away userData folder, using the real db.js + ipcHandlers.js.
//
//   npm run test:integration                                  → fresh empty DB (handler tests)
//   FIXTURE_DB=<copy of a real erp.db at schema v6 or later> npm run test:integration   → also checks every invoice total of that COPY (after the v7 upgrade)
//
// Your real database in %APPDATA% is never touched.
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-it-'));
app.setPath('userData', tmp);

const fixture = process.env.FIXTURE_DB ? path.resolve(root, process.env.FIXTURE_DB) : null;
// A permanent backup (erp.db.backup-v7-*) is made only when start-up REBUILDS a non-empty old invoice_items table (a v6 file with invoice
// lines). A fixture that is already v7 (no migration) or has no lines gets none: work out what to expect from the fixture BEFORE start-up.
let expectedBackups = 0;
if (fixture) {
  const Database = require('better-sqlite3'); const f = new Database(fixture, { readonly: true });
  try {
    const rebuilt = f.prepare('PRAGMA table_info(invoice_items)').all().some((c) => c.name === 'is_temporary');
    expectedBackups = !rebuilt && f.prepare('SELECT COUNT(*) n FROM invoice_items').get().n > 0 ? 1 : 0;
  } finally { f.close(); }
  fs.copyFileSync(fixture, path.join(tmp, 'erp.db'));
}

let passed = 0;
const ok = (name) => { passed++; console.log(`  ✔ ${name}`); };

// db.js logs every SQL statement in dev — keep only its [DB] lines
const origLog = console.log;
console.log = (...a) => { if (typeof a[0] === 'string' && a[0].startsWith('[DB]')) origLog(...a); };
const db = require(path.join(root, 'db.js'));
console.log = origLog;

const { calcInvoiceTotals, toMilli } = require(path.join(root, 'shared', 'invoiceTotals.js'));

async function main() {
  assert.equal(db.dbError, null, 'db.js reported an error: ' + db.dbError);
  console.log(`userData: ${tmp}`);

  // ─── Real data (only when a fixture DB is supplied): every stored invoice total follows the rule ───
  if (fixture) {
    console.log('\nReal data: a copy of', path.relative(root, fixture));
    const version = db.prepare('SELECT version FROM schema_version WHERE id = 1').get().version;
    assert.equal(version, 7); ok('schema_version is 7 (a v6 copy was upgraded by db.js at start-up)');
    const backups = fs.readdirSync(tmp).filter((f) => f.includes('.backup-v7-'));
    assert.equal(backups.length, expectedBackups); ok(expectedBackups ? 'the permanent v7 backup was created: ' + backups.join(', ') : 'no permanent backup (the fixture needed no invoice_items rebuild)');

    const invoices = db.prepare('SELECT invoice_id, packing, freight, riksha, grand_total, status FROM invoices').all();
    const itemsStmt = db.prepare('SELECT quantity, selling_price FROM invoice_items WHERE invoice_id = ?');
    const maalStmt = db.prepare('SELECT maal_amount FROM customer_maal_account WHERE maal_invoice_no = ?');
        let withItems = 0;
    for (const inv of invoices) {
      const items = itemsStmt.all(inv.invoice_id);
      if (!items.length) continue;
      withItems++;
      const t = calcInvoiceTotals({ items, packing: inv.packing, freight: inv.freight, riksha: inv.riksha });
      // After v4 every total is a whole rupee and equals the rule applied to its items
      assert.equal(inv.grand_total, t.grandTotal, `${inv.invoice_id} grand_total ${inv.grand_total} != ${t.grandTotal}`);
      assert.equal(inv.grand_total % 1, 0, `${inv.invoice_id} not whole`);
      const maal = maalStmt.get(inv.invoice_id);
      if (maal) assert.equal(maal.maal_amount, inv.grand_total, `${inv.invoice_id} maal == invoice`);
    }
    ok(`all ${withItems} invoices with items: grand_total == rule(items), whole rupee, maal == invoice`);

    const e6 = db.prepare("SELECT grand_total FROM invoices WHERE invoice_id = 'E-6'").get();
    if (e6) { assert.equal(e6.grand_total, 2576); ok('E-6 (unpaid) 2576.40 -> 2576'); }
    const e1020 = db.prepare("SELECT grand_total, status FROM invoices WHERE invoice_id = 'E-1020'").get();
    if (e1020) {
      assert.equal(e1020.status, 'paid'); assert.equal(e1020.grand_total, 32021);
      ok('E-1020 (32,020.80 total and payment, was stuck "overdue") -> 32,021 / 32,021, paid');
    }
  }

  // ─── Handler tests ───
  console.log('\nHandlers (real ipcHandlers.js, mock ipcMain)');
  const handlers = {};
  require(path.join(root, 'ipcHandlers.js'))({ handle: (ch, fn) => { handlers[ch] = fn; } }, db);
  const call = (ch, payload) => handlers[ch]({}, payload);

  db.prepare("INSERT OR IGNORE INTO customers (customer_id, name) VALUES ('IT-C1', 'IT Customer')").run();
  db.prepare("INSERT OR IGNORE INTO products (code, name, selling_price, is_deleted) VALUES ('it-p1', 'IT Product', 10, 0)").run();
  const mk = (items, extra = {}) => call('invoices:create', {
    customer_id: 'IT-C1', invoice_date: '2026-10-24', items, ...extra,
  });
  const stored = (id) => ({
    inv: db.prepare('SELECT * FROM invoices WHERE invoice_id = ?').get(id),
    maal: db.prepare('SELECT maal_amount FROM customer_maal_account WHERE maal_invoice_no = ?').get(id),
  });

  // 1. the exact example from the finding
  let r = await mk([{ product_code: 'it-p1', quantity: 1, selling_price: 12435.5 }]);
  assert.equal(r.success, true, JSON.stringify(r));
  let { inv, maal } = stored(r.invoice_id);
  assert.equal(inv.grand_total, 12436); assert.equal(maal.maal_amount, 12436);
  ok('₹12,435.50 items -> grand_total 12436 == maal_amount 12436');
  let got = await call('invoices:get', r.invoice_id);
  assert.equal(got.balance_due, 12436); assert.equal(got.status, 'awaiting_payment');
  ok('invoices:get balance_due == printed total');

  // 2. pay the printed amount -> paid
  let p = await call('invoices:addPayment', { invoice_id: r.invoice_id, customer_id: 'IT-C1', payment_amount: 12436, payment_type: 'Cash', payment_date: '2026-10-24' });
  assert.equal(p.new_status, 'paid'); ok('paying the printed ₹12,436 -> status paid');

  // 3. rounded-down case (E-6 style): 2576.40 -> 2576, paying 2576 settles it
  r = await mk([{ product_code: 'it-p1', quantity: 1, selling_price: 2576.4 }]);
  ({ inv } = stored(r.invoice_id)); assert.equal(inv.grand_total, 2576);
  p = await call('invoices:addPayment', { invoice_id: r.invoice_id, customer_id: 'IT-C1', payment_amount: 2576, payment_type: 'Cash', payment_date: '2026-10-24' });
  assert.equal(p.new_status, 'paid'); ok('₹2,576.40 -> 2576; paying 2576 -> paid (no 0.40 left over)');

  // 4. float traps + charges before rounding
  r = await mk([{ product_code: 'it-p1', quantity: 3, selling_price: 1.1 }, { product_code: 'it-p1', quantity: 0.125, selling_price: 10 }], { packing: 10, freight: 5, riksha: 0 });
  ({ inv } = stored(r.invoice_id));
  assert.equal(inv.grand_total, calcInvoiceTotals({ items: [{ quantity: 3, selling_price: 1.1 }, { quantity: 0.125, selling_price: 10 }], packing: 10, freight: 5 }).grandTotal);
  assert.equal(inv.grand_total % 1, 0);
  ok(`3×1.1 + 0.125×10 + packing 10 + freight 5 -> ${inv.grand_total}`);

  // 4b. lines kept to 3 decimals; rounded ONCE (0.125 x 10.5 = 1.3125 -> 1.313 ; 3 x 0.5 lines = 1.5 -> 2)
  r = await mk([{ product_code: 'it-p1', quantity: 1, selling_price: 0.5 }, { product_code: 'it-p1', quantity: 1, selling_price: 0.5 }, { product_code: 'it-p1', quantity: 1, selling_price: 0.5 }]);
  ({ inv } = stored(r.invoice_id)); assert.equal(inv.grand_total, 2);
  ok('three ₹0.50 lines -> 1.50 -> ₹2 (rounded once, not per line)');

  // 5. update recomputes invoice AND maal; status re-evaluated
  const upd = await call('invoices:update', {
    id: r.invoice_id, customer_id: 'IT-C1', invoice_date: '2026-10-24',
    items: [{ product_code: 'it-p1', quantity: 2, selling_price: 99.99 }], packing: 0, freight: 0, riksha: 0,
  });
  assert.equal(upd.success, true, JSON.stringify(upd));
  ({ inv, maal } = stored(r.invoice_id));
  assert.equal(inv.grand_total, 200); assert.equal(maal.maal_amount, 200);
  ok('update: 2 × 99.99 = 199.98 -> 200 in invoice and maal');

  // 5b. update that moves total below existing payments
  p = await call('invoices:addPayment', { invoice_id: r.invoice_id, customer_id: 'IT-C1', payment_amount: 200, payment_type: 'Cash', payment_date: '2026-10-24' });
  assert.equal(p.new_status, 'paid');
  got = await call('invoices:get', r.invoice_id);
  assert.equal(got.total_paid, 200); assert.equal(got.balance_due, 0);
  ok('pay 200 on 200 -> paid, balance_due 0');

  // 6. paise-exact payment sums
  r = await mk([{ product_code: 'it-p1', quantity: 1, selling_price: 1 }]);
  for (const amt of [0.1, 0.2]) {
    await call('invoices:addPayment', { invoice_id: r.invoice_id, customer_id: 'IT-C1', payment_amount: amt, payment_type: 'Cash', payment_date: '2026-10-24' });
  }
  got = await call('invoices:get', r.invoice_id);
  assert.equal(got.total_paid, 0.3); assert.equal(got.balance_due, 0.7);
  assert.equal(got.status, 'partially_paid');
  ok('payments 0.1 + 0.2 -> total_paid exactly 0.3, balance_due 0.7');

  // 7. invalid input is rejected and creates NOTHING (sequence not consumed)
  const seqBefore = db.prepare("SELECT last_number FROM document_sequences WHERE doc_type='invoice'").get().last_number;
  const countBefore = db.prepare('SELECT COUNT(*) c FROM invoices').get().c;
  const bad = [
    [{ product_code: 'it-p1', quantity: 'abc', selling_price: 5 }],
    [{ product_code: 'it-p1', quantity: 0, selling_price: 5 }],
    [{ product_code: 'it-p1', quantity: -2, selling_price: 5 }],
    [{ product_code: 'it-p1', quantity: 1, selling_price: '' }],
    [{ product_code: 'it-p1', quantity: 1, selling_price: -5 }],
    [{ product_code: '', quantity: 1, selling_price: 5 }],
  ];
  for (const items of bad) {
    const e = await mk(items);
    assert.ok(e.error, 'expected error for ' + JSON.stringify(items));
  }
  for (const extra of [{ packing: 'abc' }, { packing: -10 }, { freight: -1 }, { riksha: '-5' }]) {
    const eCharge = await mk([{ product_code: 'it-p1', quantity: 1, selling_price: 5 }], extra);
    assert.ok(eCharge.error, 'expected error for ' + JSON.stringify(extra));
  }
  const eUpd = await call('invoices:update', { id: r.invoice_id, customer_id: 'IT-C1', invoice_date: '2026-10-24', items: [{ product_code: 'it-p1', quantity: 'x', selling_price: 5 }] });
  assert.ok(eUpd.error);
  assert.equal(db.prepare("SELECT last_number FROM document_sequences WHERE doc_type='invoice'").get().last_number, seqBefore);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM invoices').get().c, countBefore);
  ok('invalid payloads (bad/zero/negative qty & rate, bad/negative charges) rejected; no invoice created, number not consumed');

  // 8. zero-rate invoice (free item) is allowed, total 0 -> paid
  r = await mk([{ product_code: 'it-p1', quantity: 1, selling_price: 0 }]);
  assert.equal(r.success, true); ({ inv } = stored(r.invoice_id));
  assert.equal(inv.grand_total, 0); assert.equal(inv.status, 'paid');
  ok('₹0 invoice -> total 0, status paid');

  // 9. numeric strings (as an old renderer might send) behave the same
  r = await mk([{ product_code: 'it-p1', quantity: '2.500', selling_price: '40.000' }]);
  ({ inv } = stored(r.invoice_id)); assert.equal(inv.grand_total, 100);
  ok('numeric strings "2.500" × "40.000" -> 100');

  assert.equal(toMilli(inv.grand_total), 100000);
  console.log(`\nAll ${passed} checks passed.`);
}

main()
  .then(() => { cleanup(0); })
  .catch((e) => { console.error('\n✖ FAILED:', e && e.stack || e); cleanup(1); });

function cleanup(code) {
  try { db.close(); } catch { /* ignore */ }
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  app.exit(code);
}
