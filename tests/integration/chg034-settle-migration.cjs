// Integration test for CHG-034 (migration v6): the owner's approved, settled accounts get their unpaid invoices marked paid when the
// app starts — status only; any other database (different names) is left untouched. Real db.js inside Electron.
//
//   npm run test:integration:settle-migration                       → synthetic scenarios (the approved list is injected: names are not in the code)
//   FIXTURE_DB=<copy of a real erp.db> npm run test:integration:settle-migration  → runs v1 → v6 on a COPY and judges the result
// Your real database is never modified.
const { app } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-it34-')); app.setPath('userData', tmp);
const fixture = process.env.FIXTURE_DB ? path.resolve(root, process.env.FIXTURE_DB) : null;
if (fixture) fs.copyFileSync(fixture, path.join(tmp, 'erp.db'));
const logs = []; const origLog = console.log; console.log = (...a) => { if (typeof a[0] === 'string' && a[0].startsWith('[DB]')) { logs.push(a.join(' ')); origLog(...a); } };
const db = require(path.join(root, 'db.js')); console.log = origLog;
const { settleApprovedAccounts, fingerprintOf, APPROVED_FINGERPRINTS } = require(path.join(root, 'shared', 'settleApproved.js'));
const { untouchedFingerprint } = require(path.join(root, 'shared', 'settleInvoices.js'));
let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };
const dump = (d, t) => JSON.stringify(d.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all());

async function main() {
  assert.equal(db.dbError, null, String(db.dbError));
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  const run = (sql, ...a) => db.prepare(sql).run(...a);

  // ───────── a copy of the real data: v6 ran during start-up ─────────
  if (fixture) {
    console.log('\nMigrations v1 → v6 on a copy of', fixture);
    const before = new Database(fixture, { readonly: true, fileMustExist: true });
    assert.equal(one('SELECT version v FROM schema_version WHERE id = 1').v, 6); ok('schema_version is 6');
    const line = logs.find((l) => l.includes('v6:')); assert.ok(line, 'no v6 log line'); console.log('   ', line);
    const found = Number((line.match(/(\d+) approved account/) || [])[1]);
    const unpaidOfApproved = db.prepare('SELECT customer_id, name FROM customers').all()
      .filter((c) => APPROVED_FINGERPRINTS.includes(fingerprintOf(c.customer_id, c.name)))
      .map((c) => c.customer_id);
    assert.equal(found, unpaidOfApproved.length);
    if (found === 0) { ok('this database holds none of the approved accounts: migration v6 changed nothing (as intended for any other database)'); return; }
    assert.equal(found, 19); ok('all 19 approved accounts were found by their fingerprint');
    // an approved account that did not qualify on THIS data (it still owed money) is skipped by the migration and reported — it keeps its invoices
    const skippedIds = ((line.match(/SKIPPED: (\[.*\])/) || [])[1] ? JSON.parse(line.match(/SKIPPED: (\[.*\])/)[1]) : []).map((s) => s.customer_id);
    const settledIds = unpaidOfApproved.filter((id) => !skippedIds.includes(id));
    for (const id of skippedIds) {
      const bal = one('SELECT COALESCE((SELECT SUM(maal_amount) FROM customer_maal_account WHERE customer_id = @c),0) - COALESCE((SELECT SUM(jama_amount) FROM customer_jama_account WHERE customer_id = @c),0) b', { c: id }).b;
      assert.ok(bal > 0.5, `${id} was skipped although its balance is ${bal}`);
      assert.ok(one("SELECT COUNT(*) c FROM invoices WHERE customer_id = ? AND status != 'paid'", id).c > 0, `${id} lost its unpaid invoices although it was skipped`);
    }
    const left = db.prepare(`SELECT COUNT(*) c FROM invoices WHERE status != 'paid' AND customer_id IN (${settledIds.map(() => '?').join(',')})`).get(...settledIds).c;
    assert.equal(left, 0); ok(`no invoice of the ${settledIds.length} qualifying approved accounts is left unpaid` + (skippedIds.length ? `; ${skippedIds.length} account(s) that still owed money on this data were skipped and kept their invoices (${skippedIds.join(', ')})` : ''));
    // everything else untouched by v6: compare with a database that stops at v5 is not possible here, so check the invariants directly
    for (const t of ['supplier_maal_account', 'supplier_jama_account', 'suppliers', 'supplier_orders', 'invoice_items', 'quick_sale_items', 'products'])
      assert.equal(dump(db, t), dump(before, t), `${t} changed`);
    ok('supplier tables, invoice lines, quick-sale lines and products identical to the source');
    const stillUnpaidElsewhere = db.prepare(`SELECT COUNT(*) c FROM invoices WHERE status != 'paid' AND customer_id NOT IN (${unpaidOfApproved.map(() => '?').join(',')})`).get(...unpaidOfApproved).c;
    assert.ok(stillUnpaidElsewhere > 0); ok(`other accounts keep their unpaid invoices (${stillUnpaidElsewhere})`);
    assert.equal(settleApprovedAccounts(db).invoicesSet, 0); ok('running it again changes nothing (idempotent)');
    before.close();
    return;
  }

  // ───────── synthetic scenarios ─────────
  console.log('\nSynthetic scenarios');
  assert.equal(one('SELECT version v FROM schema_version WHERE id = 1').v, 6);
  const rr = settleApprovedAccounts(db); assert.equal(rr.approvedFound, 0); assert.equal(rr.invoicesSet, 0);
  ok('on a database without any approved account (the real list) migration v6 changes nothing');

  const customer = (id, name) => run('INSERT INTO customers (customer_id, name) VALUES (?, ?)', id, name);
  const invoice = (id, cust, total, status) => {
    run('INSERT INTO invoices (invoice_id, customer_id, invoice_date, grand_total, status) VALUES (?,?,?,?,?)', id, cust, '2026-11-01', total, status);
    run('INSERT INTO customer_maal_account (customer_id, maal_date, maal_invoice_no, maal_amount) VALUES (?,?,?,?)', cust, '2026-11-01', id, total);
  };
  const pay = (cust, amount, linked = null) => run("INSERT INTO customer_jama_account (customer_id, jama_date, jama_txn_type, jama_amount, jama_remark, linked_invoice_id) VALUES (?, '2026-11-02', 'Cash', ?, 'p', ?)", cust, amount, linked);
  const status = (id) => one('SELECT status s FROM invoices WHERE invoice_id = ?', id).s;

  customer('M1', 'Sample  Name ');          // approved (name spacing / case differ from the fingerprint source on purpose)
  customer('M2', 'Owes Again');          // approved but owes money
  customer('M3', 'Other Shop Name');     // id is approved but the NAME differs -> must not match
  customer('M4', 'Approved Name');       // name is approved but the ID differs -> must not match
  customer('M5', 'Not Approved');
  invoice('M1-A', 'M1', 1000, 'awaiting_payment'); invoice('M1-B', 'M1', 500, 'partially_paid'); pay('M1', 1500);
  invoice('M2-A', 'M2', 800, 'awaiting_payment'); pay('M2', 100);
  invoice('M3-A', 'M3', 300, 'awaiting_payment'); pay('M3', 300);
  invoice('M4-A', 'M4', 300, 'awaiting_payment'); pay('M4', 300);
  invoice('M5-A', 'M5', 300, 'awaiting_payment'); pay('M5', 300);
  const fingerprints = [fingerprintOf('M1', 'Sample Name'), fingerprintOf('M2', 'owes again'), fingerprintOf('M3', 'The Name In The List'), fingerprintOf('M-OTHER', 'approved name')];
  const before = untouchedFingerprint(db);

  const r = settleApprovedAccounts(db, { fingerprints });
  assert.equal(r.approvedFound, 2); assert.equal(r.invoicesSet, 2);
  assert.deepEqual(r.skipped.map((s) => s.customer_id), ['M2']); assert.match(r.skipped[0].reason, /still owes ₹700/);
  assert.deepEqual(['M1-A', 'M1-B'].map(status), ['paid', 'paid']);
  ok('M1 (approved, balance 0, name spelled with other case / spaces) → both invoices paid');
  assert.deepEqual(['M2-A', 'M3-A', 'M4-A', 'M5-A'].map(status), ['awaiting_payment', 'awaiting_payment', 'awaiting_payment', 'awaiting_payment']);
  ok('M2 (approved but owes ₹700) skipped and reported; M3 (right id, other name), M4 (right name, other id) and M5 (not approved) untouched');
  assert.equal(untouchedFingerprint(db), before); ok('ledger, payments, totals, invoice lines and customers byte-identical');
  assert.equal(settleApprovedAccounts(db, { fingerprints }).invoicesSet, 0); ok('second run changes nothing (idempotent)');

  // a failing step inside the migration transaction rolls back
  customer('M6', 'Rollback Name'); invoice('M6-A', 'M6', 10, 'awaiting_payment'); pay('M6', 10);
  const tx = db.transaction(() => { settleApprovedAccounts(db, { fingerprints: [fingerprintOf('M6', 'rollback name')] }); throw new Error('boom'); });
  assert.throws(tx, /boom/); assert.equal(status('M6-A'), 'awaiting_payment');
  ok('an error after the settle rolls the status change back');
}

main().then(() => { console.log(`\nAll ${passed} checks passed.`); cleanup(0); }).catch((e) => { console.error('\n✖ FAILED:', (e && e.stack) || e); cleanup(1); });
function cleanup(code) { try { db.close(); } catch { /* ignore */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ } app.exit(code); }
