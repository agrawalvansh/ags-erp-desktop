// Integration test for CHG-003 / CHG-028 (migration v4: customer-side AMOUNTS -> whole rupees; rates, old line items and
// old charges are frozen; another customer's ledger row is never overwritten), run INSIDE Electron.
//
//   npm run test:integration:whole-rupee                             → synthetic scenarios on a fresh DB
//   FIXTURE_DB=<path to any erp.db> npm run test:integration:whole-rupee   → also runs v4 on a COPY of that DB
// (PowerShell: $env:FIXTURE_DB="$env:APPDATA\ags-erp\erp.db"; npm run test:integration:whole-rupee)
// Your real database is never modified.
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');

const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-it4-'));
app.setPath('userData', tmp);
const fixture = process.env.FIXTURE_DB ? path.resolve(root, process.env.FIXTURE_DB) : null;
if (fixture) fs.copyFileSync(fixture, path.join(tmp, 'erp.db'));

let passed = 0;
const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };
const origLog = console.log;
console.log = (...a) => { if (typeof a[0] === 'string' && a[0].startsWith('[DB]')) origLog(...a); };
const db = require(path.join(root, 'db.js'));
console.log = origLog;
const { roundAllMoneyToWhole, TARGETS } = require(path.join(root, 'shared', 'wholeRupeeMigration.js'));
const { toMilli, recomputeAllInvoices } = require(path.join(root, 'shared', 'invoiceTotals.js'));
const hasPaise = (v) => v !== null && v !== undefined && toMilli(v) % 1000 !== 0;

function noPaiseAnywhere() {
  for (const [table, cols] of TARGETS) for (const col of cols) {
    const n = db.prepare(`SELECT ${col} v FROM ${table} WHERE ${col} IS NOT NULL`).all().filter((r) => hasPaise(r.v)).length;
    assert.equal(n, 0, `${table}.${col} still has paise`);
  }
}
const dump = (d, t) => JSON.stringify(d.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all());

async function main() {
  assert.equal(db.dbError, null, String(db.dbError));
  console.log(`userData: ${tmp}`);

  // ───────── Real/fixture DB: v4 ran during startup ─────────
  if (fixture) {
    console.log('\nMigration v4 on a copy of', fixture);
    const before = new Database(fixture, { readonly: true, fileMustExist: true });
    assert.equal(db.prepare('SELECT version FROM schema_version WHERE id=1').get().version, 4); ok('schema_version is 4');
    assert.ok(fs.readdirSync(tmp).some((f) => f.includes('.backup-v4-')), 'v4 backup missing'); ok('permanent erp.db.backup-v4-* created');
    noPaiseAnywhere(); ok('no paise left in any target column');

    // supplier ledger byte-identical
    for (const t of ['supplier_maal_account', 'supplier_jama_account', 'suppliers', 'supplier_orders']) {
      assert.equal(dump(db, t), dump(before, t), `${t} changed`);
    }
    ok('supplier ledger & supplier tables untouched (identical to the source DB)');

    // CHG-028: rates and old documents are frozen: line items, quick-sale lines, products, orders identical to the source
    for (const t of ['invoice_items', 'quick_sale_items', 'products', 'customer_order_items', 'supplier_order_items']) {
      assert.equal(dump(db, t), dump(before, t), `${t} changed`);
    }
    const chargesOf = (d) => JSON.stringify(d.prepare('SELECT invoice_id, customer_id, invoice_date, remark, packing, freight, riksha FROM invoices ORDER BY rowid').all());
    assert.equal(chargesOf(db), chargesOf(before), 'invoice charges changed');
    ok('frozen: line items, quick-sale lines, products, order rates and the packing / freight / riksha of old invoices identical to the source');

    // maal == invoice and status consistent with payments for EVERY invoice
    const invs = db.prepare('SELECT invoice_id, grand_total, status FROM invoices').all();
    const paid = db.prepare('SELECT COALESCE(SUM(jama_amount),0) p FROM customer_jama_account WHERE linked_invoice_id = ?');
    const maal = db.prepare('SELECT maal_amount FROM customer_maal_account WHERE maal_invoice_no = ?');
    const was = new Map(before.prepare('SELECT invoice_id, status, grand_total FROM invoices').all().map((r) => [r.invoice_id, r]));
    let statusDiff = 0;
    for (const i of invs) {
      const m = maal.get(i.invoice_id);
      if (m) assert.equal(m.maal_amount, i.grand_total, `${i.invoice_id} maal != invoice`);
      const p = paid.get(i.invoice_id).p;
      if (i.grand_total > 0 && p >= i.grand_total && was.get(i.invoice_id).grand_total === i.grand_total && was.get(i.invoice_id).status !== i.status) statusDiff++;
      if (hasPaise(was.get(i.invoice_id).grand_total) || hasPaise(p)) {
        // an invoice that was settled before must still be settled
        const wasPaid = before.prepare('SELECT COALESCE(SUM(jama_amount),0) p FROM customer_jama_account WHERE linked_invoice_id = ?').get(i.invoice_id).p;
        if (wasPaid >= was.get(i.invoice_id).grand_total && was.get(i.invoice_id).grand_total > 0) assert.equal(i.status, 'paid', `${i.invoice_id} was settled but is ${i.status}`);
      }
    }
    ok('maal == invoice for every invoice; every previously-settled rounded invoice is still paid');

    // untouched columns: statuses of invoices that were not rounded are unchanged
    for (const i of invs) {
      const w = was.get(i.invoice_id);
      if (!hasPaise(w.grand_total)) {
        const hadPaiseInPayments = before.prepare('SELECT jama_amount a FROM customer_jama_account WHERE linked_invoice_id = ?').all(i.invoice_id).some((r) => hasPaise(r.a));
        if (!hadPaiseInPayments) assert.equal(i.status, w.status, `${i.invoice_id} status changed unexpectedly`);
      }
    }
    ok('invoices with no paise keep their exact status');

    // idempotent
    const again = roundAllMoneyToWhole(db);
    assert.equal(again.total, 0); ok('second run changes nothing (idempotent)');
    before.close();
  }

  // ───────── Synthetic scenarios (function called directly on the live schema) ─────────
  console.log('\nSynthetic scenarios');
  db.exec("INSERT OR IGNORE INTO customers (customer_id, name) VALUES ('T1','T One')");
  db.exec("INSERT OR IGNORE INTO products (code,name,cost_price,selling_price,is_deleted) VALUES ('t-p','T Product',10.4,20.5,0)");
  const inv = db.prepare('INSERT INTO invoices (invoice_id,customer_id,invoice_date,grand_total,packing,freight,riksha,status) VALUES (?,?,?,?,?,?,?,?)');
  const maalIns = db.prepare('INSERT INTO customer_maal_account (customer_id,maal_date,maal_invoice_no,maal_amount,maal_remark) VALUES (?,?,?,?,?)');
  const pay = db.prepare('INSERT INTO customer_jama_account (customer_id,jama_date,jama_txn_type,jama_amount,jama_remark,linked_invoice_id) VALUES (?,?,?,?,?,?)');
  // S-A settled both with .5 → both round UP together, stays paid
  inv.run('T-A', 'T1', '2026-11-01', 200.5, 0, 0, 0, 'paid'); maalIns.run('T1', '2026-11-01', 'T-A', 200.5, ''); pay.run('T1', '2026-11-01', 'Cash', 200.5, 'x', 'T-A');
  // S-B partial: total 100.4 payment 50.5
  inv.run('T-B', 'T1', '2026-11-01', 100.4, 0, 0, 0, 'partially_paid'); maalIns.run('T1', '2026-11-01', 'T-B', 100.4, ''); pay.run('T1', '2026-11-01', 'Cash', 50.5, 'x', 'T-B');
  // S-C unpaid awaiting, with a stale overdue notification
  inv.run('T-C', 'T1', '2026-11-01', 999.6, 0, 0, 0, 'awaiting_payment'); maalIns.run('T1', '2026-11-01', 'T-C', 999.6, '');
  db.prepare("INSERT INTO notifications (type,account_id,account_name,invoice_no,invoice_date,pending_amount,message,is_read,created_at,reminder_key) VALUES ('invoice_overdue','T1','T One','T-C','2026-11-01',999.6,'m',0,'2026-11-01','overdue_invoice_T-C')").run();
  // S-D payment smaller than 0.5 → rounds to 0
  pay.run('T1', '2026-11-01', 'Cash', 0.4, 'tiny', null);
  // S-E manual maal-only + products with paise + order/qs rates
  maalIns.run('T1', '2026-11-01', 'MANUAL-1', 2576.4, 'manual');
  db.exec("INSERT INTO quick_sales (qs_id,qs_date,total) VALUES ('QS-T','2026-11-01',99.5)");
  db.exec("INSERT INTO quick_sale_items (qs_id,product_code,quantity,selling_price) VALUES ('QS-T','t-p',1.5,33.3)");
  // supplier ledger row with paise must stay
  db.exec("INSERT OR IGNORE INTO suppliers (supplier_id,name) VALUES ('S1','S One')");
  db.exec("INSERT INTO supplier_jama_account (supplier_id,jama_date,jama_txn_type,jama_amount,jama_remark) VALUES ('S1','2026-11-01','Cash',123.45,'keep')");
  // invoice_items with fractional quantity must stay (history)
  db.exec("INSERT INTO invoice_items (invoice_id,product_code,quantity,selling_price) VALUES ('T-B','t-p',0.125,10)");

  // CHG-028: an old document with decimals in its charge and rate stays exactly as saved
  inv.run('T-D', 'T1', '2026-11-01', 5000, 3753.45, 0, 0, 'awaiting_payment'); maalIns.run('T1', '2026-11-01', 'T-D', 5000, '');
  db.exec("INSERT INTO invoice_items (invoice_id,product_code,quantity,selling_price) VALUES ('T-D','t-p',100,4.5)");
  // CHG-028: the PROD "E-37" pattern — T2 has a MANUAL entry carrying the number of T1's invoice (entered before the invoice existed)
  db.exec("INSERT OR IGNORE INTO customers (customer_id, name) VALUES ('T2','T Two')");
  maalIns.run('T2', '2026-11-01', 'T-37', 75069, 'manual, same number as the invoice of T1');
  inv.run('T-37', 'T1', '2026-11-01', 78822.45, 0, 0, 0, 'awaiting_payment'); maalIns.run('T1', '2026-11-01', 'T-37', 78822.45, '');
  db.exec("INSERT INTO invoice_items (invoice_id,product_code,quantity,selling_price) VALUES ('T-37','t-p',1,78822.45)");

  const r = roundAllMoneyToWhole(db);
  noPaiseAnywhere(); ok('after the run: no paise left in any target column');
  const g = (id) => db.prepare('SELECT grand_total, status FROM invoices WHERE invoice_id = ?').get(id);
  const m = (id) => db.prepare('SELECT maal_amount FROM customer_maal_account WHERE maal_invoice_no = ?').get(id).maal_amount;
  const p = (id) => db.prepare('SELECT SUM(jama_amount) s FROM customer_jama_account WHERE linked_invoice_id = ?').get(id).s;
  assert.deepEqual(g('T-A'), { grand_total: 201, status: 'paid' }); assert.equal(p('T-A'), 201); assert.equal(m('T-A'), 201);
  ok('settled 200.50 / 200.50 → 201 / 201, still paid, maal 201');
  assert.equal(g('T-B').grand_total, 100); assert.equal(p('T-B'), 51); assert.equal(g('T-B').status, 'partially_paid');
  ok('partial: 100.40 total / 50.50 payment → 100 / 51 (half-up), stays partially_paid');
  assert.deepEqual(g('T-C'), { grand_total: 1000, status: 'awaiting_payment' }); assert.equal(m('T-C'), 1000);
  assert.equal(db.prepare("SELECT pending_amount a FROM notifications WHERE invoice_no='T-C'").get().a, 1000);
  ok('unpaid 999.60 → 1000, status kept, stale overdue notification amount refreshed to 1000');
  assert.equal(db.prepare("SELECT jama_amount a FROM customer_jama_account WHERE jama_remark='tiny'").get().a, 0);
  ok('0.40 payment → 0 (row kept, amount 0)');
  assert.equal(m('MANUAL-1'), 2576); ok('manual maal 2576.40 → 2576');
  assert.equal(db.prepare("SELECT total t FROM quick_sales WHERE qs_id='QS-T'").get().t, 100);
  assert.equal(db.prepare("SELECT selling_price s FROM quick_sale_items WHERE qs_id='QS-T'").get().s, 33.3);
  ok('quick sale total 99.50 → 100; its old line rate 33.30 stays 33.30 (CHG-028: old documents are frozen)');
  const pr = db.prepare("SELECT cost_price c, selling_price s FROM products WHERE code='t-p'").get();
  assert.deepEqual(pr, { c: 10.4, s: 20.5 }); ok('product prices 10.40 / 20.50 stay exactly as saved (rates may have decimals)');
  assert.equal(db.prepare("SELECT packing p FROM invoices WHERE invoice_id='T-D'").get().p, 3753.45);
  assert.equal(db.prepare("SELECT selling_price s FROM invoice_items WHERE invoice_id='T-D'").get().s, 4.5);
  ok('an old invoice keeps its packing charge 3753.45 and its line rate 4.50');
  assert.equal(g('T-37').grand_total, 78822);
  assert.equal(db.prepare("SELECT maal_amount a FROM customer_maal_account WHERE customer_id='T1' AND maal_invoice_no='T-37'").get().a, 78822);
  assert.equal(db.prepare("SELECT maal_amount a FROM customer_maal_account WHERE customer_id='T2' AND maal_invoice_no='T-37'").get().a, 75069);
  ok('E-37 pattern (v4): T1\'s invoice and its own ledger row become 78,822; T2\'s manual entry with the same number stays 75,069');
  assert.equal(db.prepare("SELECT jama_amount a FROM supplier_jama_account WHERE jama_remark='keep'").get().a, 123.45);
  ok('supplier ledger paise (123.45) untouched');
  assert.equal(db.prepare("SELECT quantity q FROM invoice_items WHERE invoice_id='T-B'").get().q, 0.125);
  ok('fractional QUANTITY (0.125) untouched');
  assert.equal(roundAllMoneyToWhole(db).total, 0); ok('rerun → 0 changes (idempotent)');
  assert.ok(r.total > 0 && r.perColumn['invoices.grand_total'] >= 3);

  // transaction safety: a failing step leaves nothing half-done
  const snap = dump(db, 'customer_maal_account');
  db.exec("INSERT INTO customer_maal_account (customer_id,maal_date,maal_invoice_no,maal_amount) VALUES ('T1','2026-11-01','ROLL-1',5.5)");
  const tx = db.transaction(() => { roundAllMoneyToWhole(db); throw new Error('boom'); });
  assert.throws(tx, /boom/);
  assert.equal(db.prepare("SELECT maal_amount a FROM customer_maal_account WHERE maal_invoice_no='ROLL-1'").get().a, 5.5);
  ok('error inside the transaction rolls the whole rounding back');
  void snap;

  // CHG-028: the same E-37 pattern through the v2 / v3 path (recomputeAllInvoices): the total CHANGES, another customer's entry must not
  db.exec("DELETE FROM invoice_items WHERE invoice_id IN ('T-B','T-D','T-37')");   // keep this check independent of the earlier synthetic invoices
  maalIns.run('T2', '2026-11-01', 'T-38', 9999, 'manual');
  inv.run('T-38', 'T1', '2026-11-01', 100, 0, 0, 0, 'awaiting_payment'); maalIns.run('T1', '2026-11-01', 'T-38', 100, '');
  db.exec("INSERT INTO invoice_items (invoice_id,product_code,quantity,selling_price) VALUES ('T-38','t-p',2,100)");
  const changes = recomputeAllInvoices(db);
  assert.ok(changes.some((c) => c.invoice_id === 'T-38' && c.to === 200), JSON.stringify(changes));
  assert.equal(db.prepare("SELECT maal_amount a FROM customer_maal_account WHERE customer_id='T1' AND maal_invoice_no='T-38'").get().a, 200);
  assert.equal(db.prepare("SELECT maal_amount a FROM customer_maal_account WHERE customer_id='T2' AND maal_invoice_no='T-38'").get().a, 9999);
  ok('E-37 pattern (v2 / v3 recompute): T1\'s invoice and its own ledger row change to 200; T2\'s manual entry with the same number stays 9,999');

  console.log(`\nAll ${passed} checks passed.`);
}

main().then(() => cleanup(0)).catch((e) => { console.error('\n✖ FAILED:', (e && e.stack) || e); cleanup(1); });
function cleanup(code) {
  try { db.close(); } catch { /* ignore */ }
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  app.exit(code);
}
