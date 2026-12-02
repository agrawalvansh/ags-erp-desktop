// Integration test for CHG-033: the one-off "mark the unpaid invoices of the approved, settled accounts as PAID" step.
// It must change ONLY invoices.status. Real db.js inside Electron.
//
//   npm run test:integration:settle                                   → synthetic scenarios on a fresh DB
//   FIXTURE_DB=<copy of a real erp.db> npm run test:integration:settle → also runs the 19 approved accounts on a COPY of it
// (the file is first migrated to the current schema by db.js, like a real start of the app). Your real database is never modified.
const { app } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-it33-')); app.setPath('userData', tmp);
const fixture = process.env.FIXTURE_DB ? path.resolve(root, process.env.FIXTURE_DB) : null;
if (fixture) fs.copyFileSync(fixture, path.join(tmp, 'erp.db'));
const origLog = console.log; console.log = (...a) => { if (typeof a[0] === 'string' && a[0].startsWith('[DB]')) origLog(...a); };
const db = require(path.join(root, 'db.js')); console.log = origLog;
const { settleInvoices, parseAccountIds, untouchedFingerprint } = require(path.join(root, 'shared', 'settleInvoices.js'));
let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };

async function main() {
  assert.equal(db.dbError, null, String(db.dbError));
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  const run = (sql, ...a) => db.prepare(sql).run(...a);

  // ───────── the 19 approved accounts on a copy of the real data ─────────
  if (fixture) {
    console.log('\nThe 19 approved accounts on a copy of', fixture);
    const approvedFile = process.env.ACCOUNTS_FILE ? path.resolve(root, process.env.ACCOUNTS_FILE) : path.join(root, 'docs', 'prod-settle-approved-29nov.txt');
    const accounts = parseAccountIds(fs.readFileSync(approvedFile, 'utf8'));
    assert.equal(accounts.length, 19); ok('the approved list holds 19 accounts');
    const statusCount = () => JSON.stringify(db.prepare('SELECT status, COUNT(*) c FROM invoices GROUP BY status ORDER BY status').all());
    // NOTE (CHG-034): migration v6 runs while db.js starts and has ALREADY settled these accounts on a real copy; the script then
    // finds nothing left to do. (The statuses the script itself changes are covered by the synthetic scenarios below.)
    assert.ok(one('SELECT version v FROM schema_version WHERE id = 1').v >= 6); ok('the database is at schema v6 or newer after start-up');
    const before = statusCount(); const fp = untouchedFingerprint(db);
    const dry = settleInvoices(db, { accounts, apply: false });
    assert.equal(statusCount(), before); assert.equal(dry.applied, false);
    assert.equal(dry.plan.filter((a) => a.outcome === 'skipped').length, 0, JSON.stringify(dry.plan.filter((a) => a.outcome === 'skipped')));
    assert.equal(dry.plan.reduce((n, a) => n + a.invoices.length, 0), 0); ok('all 19 accounts still qualify (balance 0 / in credit) and the script finds no unpaid invoice left');
    const left = db.prepare(`SELECT COUNT(*) c FROM invoices WHERE status != 'paid' AND customer_id IN (${accounts.map(() => '?').join(',')})`).get(...accounts).c;
    assert.equal(left, 0); ok('no invoice of the 19 accounts is unpaid');
    assert.equal(settleInvoices(db, { accounts, apply: true }).invoicesSet, 0); assert.equal(untouchedFingerprint(db), fp); assert.equal(statusCount(), before);
    ok('running the script again changes nothing (idempotent)');
    return;   // the synthetic scenarios use their own customers; they run on the fresh database
  }

  // ───────── synthetic scenarios ─────────
  console.log('\nSynthetic scenarios');
  const customer = (id, name) => run('INSERT INTO customers (customer_id, name) VALUES (?, ?)', id, name);
  const invoice = (id, cust, total, status, date = '2026-11-01') => {
    run('INSERT INTO invoices (invoice_id, customer_id, invoice_date, grand_total, status) VALUES (?,?,?,?,?)', id, cust, date, total, status);
    run("INSERT INTO invoice_items (invoice_id, product_code, quantity, selling_price) VALUES (?, 'X', 1, ?)", id, total);
    run('INSERT INTO customer_maal_account (customer_id, maal_date, maal_invoice_no, maal_amount) VALUES (?,?,?,?)', cust, date, id, total);
  };
  const pay = (cust, amount, linked = null) => run("INSERT INTO customer_jama_account (customer_id, jama_date, jama_txn_type, jama_amount, jama_remark, linked_invoice_id) VALUES (?, '2026-11-02', 'Cash', ?, 'p', ?)", cust, amount, linked);
  run("INSERT INTO products (code, name, selling_price) VALUES ('X', 'X', 1)");
  customer('S1', 'Settled One'); customer('S2', 'Owes Again'); customer('S3', 'In Credit'); customer('S4', 'Not Approved'); customer('S5', 'Already Paid');
  // S1: two unpaid invoices (one part-paid), payments not linked cover everything -> balance 0
  invoice('S1-A', 'S1', 1000, 'awaiting_payment'); invoice('S1-B', 'S1', 500, 'partially_paid'); pay('S1', 1000, null); pay('S1', 500, 'S1-B');
  // S2: approved but owes money -> skipped
  invoice('S2-A', 'S2', 800, 'awaiting_payment'); pay('S2', 100, null);
  // S3: in credit
  invoice('S3-A', 'S3', 300, 'awaiting_payment'); invoice('S3-B', 'S3', 200, 'overdue'); pay('S3', 800, null);
  // S4: balance 0 but NOT in the approved list -> untouched
  invoice('S4-A', 'S4', 400, 'awaiting_payment'); pay('S4', 400, null);
  // S5: everything already paid
  invoice('S5-A', 'S5', 100, 'paid', '2026-10-01'); pay('S5', 100, 'S5-A');
  // notifications of the invoices that become paid
  const maalId = (inv, cust) => one('SELECT id FROM customer_maal_account WHERE maal_invoice_no = ? AND customer_id = ?', inv, cust).id;
  const notif = (key) => run("INSERT INTO notifications (type, account_id, account_name, invoice_no, pending_amount, message, created_at, reminder_key) VALUES ('x','S','S','S',1,'m','2026-11-01',?)", key);
  notif('overdue_invoice_S3-B'); notif(`customer:maal:${maalId('S1-A', 'S1')}`); notif('overdue_invoice_S2-A'); notif('keep-me');
  const status = (id) => one('SELECT status s FROM invoices WHERE invoice_id = ?', id).s;
  const before = untouchedFingerprint(db);
  const accounts = ['S1', 'S2', 'S3', 'S5', 'S9', 'S1'];   // S2 owes, S9 does not exist, S1 listed twice, S4 not listed

  // 1. dry run: plans, writes nothing
  let r = settleInvoices(db, { accounts, apply: false });
  const byId = Object.fromEntries(r.plan.map((a) => [a.customer_id, a]));
  assert.equal(r.plan.length, 5); assert.equal(r.applied, false);
  assert.deepEqual(byId.S1.invoices.map((i) => i.invoice_id), ['S1-A', 'S1-B']);
  assert.deepEqual(byId.S3.invoices.map((i) => i.invoice_id), ['S3-A', 'S3-B']);
  assert.equal(byId.S2.outcome, 'skipped'); assert.match(byId.S2.reason, /still owes ₹700/);
  assert.equal(byId.S9.outcome, 'skipped'); assert.match(byId.S9.reason, /not found/);
  assert.equal(byId.S5.outcome, 'settle'); assert.equal(byId.S5.invoices.length, 0);
  assert.equal(byId.S3.balance, -300);
  assert.deepEqual(['S1-A', 'S1-B', 'S2-A', 'S3-A', 'S3-B', 'S4-A', 'S5-A'].map(status), ['awaiting_payment', 'partially_paid', 'awaiting_payment', 'awaiting_payment', 'overdue', 'awaiting_payment', 'paid']);
  assert.equal(one('SELECT COUNT(*) c FROM notifications').c, 4);
  ok('dry run: plans S1 (2 invoices), S3 in credit (2 invoices), S5 nothing to do; skips S2 (still owes ₹700) and S9 (not found); writes nothing');

  // 2. apply
  r = settleInvoices(db, { accounts, apply: true });
  assert.equal(r.applied, true); assert.equal(r.invoicesSet, 4);
  assert.deepEqual(['S1-A', 'S1-B', 'S3-A', 'S3-B'].map(status), ['paid', 'paid', 'paid', 'paid']);
  assert.deepEqual(['S2-A', 'S4-A', 'S5-A'].map(status), ['awaiting_payment', 'awaiting_payment', 'paid']);
  ok('apply: the four invoices of S1 and S3 are paid; S2 (owes), S4 (not approved) untouched; S5 stays paid');
  assert.equal(untouchedFingerprint(db), before); ok('ledger, payments (none linked / split / added), invoice totals, lines and customers byte-identical');
  assert.equal(r.notificationsCleared, 2);
  assert.equal(one("SELECT COUNT(*) c FROM notifications WHERE reminder_key IN ('overdue_invoice_S3-B', ?)", `customer:maal:${maalId('S1-A', 'S1')}`).c, 0);
  assert.equal(one("SELECT COUNT(*) c FROM notifications WHERE reminder_key IN ('overdue_invoice_S2-A', 'keep-me')").c, 2);
  ok('the overdue / daily-scan notices of the settled invoices are cleared (as the app does); every other notification stays');

  // 3. idempotent; an account that later owes money is not touched
  assert.equal(settleInvoices(db, { accounts, apply: true }).invoicesSet, 0); ok('a second run changes nothing (idempotent)');
  invoice('S1-C', 'S1', 250, 'awaiting_payment');   // S1 now owes 250 again
  r = settleInvoices(db, { accounts: ['S1'], apply: true });
  assert.equal(r.plan[0].outcome, 'skipped'); assert.equal(status('S1-C'), 'awaiting_payment');
  ok('an approved account that owes money again (new invoice ₹250) is skipped, not touched');

  // 4. the app's own recalculation still works afterwards (the status is a label, not a lock)
  const h = {}; require(path.join(root, 'ipcHandlers.js'))({ handle: (c, f) => { h[c] = f; } }, db);
  const rr = await h['invoices:addPayment']({}, { invoice_id: 'S3-A', customer_id: 'S3', payment_amount: 50, payment_type: 'Cash', payment_date: '2026-11-05', remark: '' });
  assert.ok(!rr.error, JSON.stringify(rr));
  assert.equal(status('S3-A'), 'partially_paid');
  ok('known limitation shown honestly: adding a payment to a settled invoice makes the app recalculate it from the LINKED payments (S3-A shows partial again)');

  // 5. a failing step rolls everything back
  customer('S6', 'Rollback'); invoice('S6-A', 'S6', 10, 'awaiting_payment'); pay('S6', 10, null);
  const tx = db.transaction(() => { settleInvoices(db, { accounts: ['S6'], apply: true }); throw new Error('boom'); });
  assert.throws(tx, /boom/); assert.equal(status('S6-A'), 'awaiting_payment');
  ok('an error after the apply rolls the status change back');

  // 6. the account list parser
  assert.deepEqual(parseAccountIds('AGS-C-3, AGS-C-4;AGS-C-3\n# comment\nAGS-C-10   # Sample Name\n\n'), ['AGS-C-3', 'AGS-C-4', 'AGS-C-10']);
  ok('account list parser: commas, newlines, comments, duplicates');
}

main().then(() => { console.log(`\nAll ${passed} checks passed.`); cleanup(0); }).catch((e) => { console.error('\n✖ FAILED:', (e && e.stack) || e); cleanup(1); });
function cleanup(code) { try { db.close(); } catch { /* ignore */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ } app.exit(code); }
