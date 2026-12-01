// Integration test for CHG-029 (migration v5 "PROD alignment"): invoice statuses raised to what the linked payments say
// (never lowered), notification amounts, document counters, empty legacy tables dropped. Real db.js inside Electron.
//
//   npm run test:integration:prod-alignment                       → synthetic scenarios on a fresh DB
//   FIXTURE_DB=<path to a copy of any erp.db> npm run test:integration:prod-alignment   → also runs v1 → v5 on a COPY of it
// Your real database is never modified.
const { app } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-it29-')); app.setPath('userData', tmp);
const fixture = process.env.FIXTURE_DB ? path.resolve(root, process.env.FIXTURE_DB) : null;
if (fixture) fs.copyFileSync(fixture, path.join(tmp, 'erp.db'));
const origLog = console.log; console.log = (...a) => { if (typeof a[0] === 'string' && a[0].startsWith('[DB]')) origLog(...a); };
const db = require(path.join(root, 'db.js')); console.log = origLog;
const { alignProdData } = require(path.join(root, 'shared', 'prodAlignment.js'));
let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };
const dump = (d, t) => JSON.stringify(d.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all());

async function main() {
  assert.equal(db.dbError, null, String(db.dbError));
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  const run = (sql, ...a) => db.prepare(sql).run(...a);

  // ───────── a copy of a real database: v5 ran during start-up ─────────
  if (fixture) {
    console.log('\nMigrations on a copy of', fixture);
    const before = new Database(fixture, { readonly: true, fileMustExist: true });
    assert.ok(one('SELECT version v FROM schema_version WHERE id = 1').v >= 5); ok('schema_version is at least 5 (later migrations may follow)');
    for (const t of ['invoices', 'customer_maal_account', 'customer_jama_account', 'customers', 'products', 'invoice_items'])
      assert.equal(one(`SELECT COUNT(*) c FROM ${t}`).c, before.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c, `${t}: rows added or lost`);
    ok('no rows added or lost');
    const paid = new Map(db.prepare('SELECT linked_invoice_id id, SUM(jama_amount) p FROM customer_jama_account WHERE linked_invoice_id IS NOT NULL GROUP BY 1').all().map((r) => [r.id, r.p]));
    const rank = { awaiting_payment: 0, overdue: 0, partially_paid: 1, paid: 2 };
    const stale = db.prepare('SELECT invoice_id, grand_total, status FROM invoices').all().filter((i) => {
      const p = paid.get(i.invoice_id) || 0; const want = (i.grand_total === 0 || p >= i.grand_total) ? 'paid' : (p > 0 ? 'partially_paid' : 'awaiting_payment');
      return rank[want] > rank[i.status];
    });
    assert.equal(stale.length, 0, `stale statuses left: ${stale.map((s) => s.invoice_id).join(', ')}`);
    ok('no invoice is shown as less paid than its linked payments say');
    const names = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
    assert.ok(!names.some((n) => /^reusable_/.test(n)), 'reusable_* tables still present');
    if (before.prepare("SELECT 1 FROM sqlite_master WHERE name = 'migration_history'").get()) assert.ok(names.includes('migration_history'), 'migration_history must be kept');
    ok('the empty legacy reusable_* tables are gone, migration_history is kept');
    for (const t of ['supplier_maal_account', 'supplier_jama_account', 'suppliers', 'supplier_orders', 'supplier_order_items', 'invoice_items', 'quick_sale_items', 'products'])
      assert.equal(dump(db, t), dump(before, t), `${t} changed`);
    ok('supplier tables, invoice lines, quick-sale lines and products identical to the source');
    assert.equal(alignProdData(db).statusChanges.length, 0); ok('a second run changes nothing (idempotent)');
    before.close();
    return;   // the synthetic scenarios below use their own invoice numbers; they run on the fresh database (no FIXTURE_DB)
  }

  // ───────── synthetic scenarios (the function called directly on the live schema) ─────────
  console.log('\nSynthetic scenarios');
  run("INSERT INTO customers (customer_id, name) VALUES ('C1','C One'), ('C2','C Two')");
  const inv = (id, total, status, paidAmounts = []) => {
    run('INSERT INTO invoices (invoice_id, customer_id, invoice_date, grand_total, status) VALUES (?,?,?,?,?)', id, 'C1', '2026-11-01', total, status);
    run('INSERT INTO customer_maal_account (customer_id, maal_date, maal_invoice_no, maal_amount) VALUES (?,?,?,?)', 'C1', '2026-11-01', id, total);
    for (const a of paidAmounts) run("INSERT INTO customer_jama_account (customer_id, jama_date, jama_txn_type, jama_amount, jama_remark, linked_invoice_id) VALUES ('C1','2026-11-02','Cash',?,?,?)", a, `Invoice ${id}`, id);
  };
  inv('A', 1000, 'awaiting_payment', [1000]);          // fully paid, stored awaiting      -> paid
  inv('B', 1000, 'awaiting_payment', [250, 150]);      // part paid, stored awaiting       -> partially_paid
  inv('C', 1000, 'awaiting_payment');                  // nothing paid                     -> stays
  inv('D', 1000, 'paid');                              // manual "paid", no payments       -> stays paid
  inv('E', 1000, 'partially_paid', [1000]);            // paid in full, stored partial     -> paid
  inv('F', 1000, 'overdue');                           // overdue, nothing paid            -> stays overdue
  inv('G', 0, 'awaiting_payment');                     // zero invoice                     -> paid
  inv('H', 1000, 'paid', [500]);                       // stored paid, payments say half   -> NEVER lowered
  inv('I', 1000, 'awaiting_payment', [1500]);          // overpaid                         -> paid
  inv('J', 100.4, 'awaiting_payment', [100.4]);        // float-safe equal amounts         -> paid
  const status = (id) => one('SELECT status s FROM invoices WHERE invoice_id = ?', id).s;

  // notifications
  const notif = (type, account, invoice, amount) => run("INSERT INTO notifications (type, account_id, account_name, invoice_no, pending_amount, message, created_at, reminder_key) VALUES (?,?,?,?,?,'m','2026-11-01',?)",
    type, account, account, invoice, amount, `k-${type}-${account}-${invoice}-${amount}`);
  notif('customer', 'C1', 'B', 999);           // -> 600
  notif('invoice_overdue', 'C1', 'C', 1);      // -> 1000
  notif('customer', 'C2', 'A', 777);           // invoice A belongs to C1, not C2 -> untouched
  notif('other', 'C1', 'B', 5);                // another notification type -> untouched
  notif('customer', 'C1', null, 3);            // no invoice number -> untouched
  notif('customer', 'C1', 'A', 500);           // paid invoice -> 0
  const amount = (type, account, invoice) => one('SELECT pending_amount a FROM notifications WHERE type = ? AND account_id = ? AND invoice_no IS ?', type, account, invoice).a;

  // counters and legacy tables
  run("UPDATE document_sequences SET last_number = 3 WHERE doc_type = 'invoice'");
  run("INSERT INTO invoices (invoice_id, customer_id, invoice_date, grand_total, status) VALUES ('E-50','C1','2026-11-01',10,'awaiting_payment')");
  run("INSERT INTO customer_maal_account (customer_id, maal_date, maal_invoice_no, maal_amount) VALUES ('C1','2026-11-01','E-50',10)");
  run("UPDATE document_sequences SET last_number = 10 WHERE doc_type = 'quick_sale'");
  run("INSERT INTO quick_sales (qs_id, qs_date, total) VALUES ('QS-5','2026-11-01',1)");
  run("INSERT INTO customers (customer_id, name) VALUES ('C3','C Three')");
  run("INSERT INTO customer_orders (order_id, customer_id, order_date) VALUES ('O-C-7','C3','2026-11-01')");
  run("UPDATE document_sequences SET last_number = 4 WHERE doc_type = 'supplier_order'");
  for (const t of ['reusable_invoice_numbers', 'reusable_quick_sale_numbers', 'reusable_customer_order_numbers', 'reusable_supplier_order_numbers']) db.exec(`CREATE TABLE ${t} (invoice_number INTEGER PRIMARY KEY)`);
  db.exec('INSERT INTO reusable_quick_sale_numbers VALUES (7)');       // not empty -> must be KEPT
  db.exec("CREATE TABLE migration_history (id INTEGER PRIMARY KEY AUTOINCREMENT, migration_name TEXT NOT NULL UNIQUE, executed_at TEXT NOT NULL)");
  db.exec("INSERT INTO migration_history (migration_name, executed_at) VALUES ('old_step', '2025-12-26')");
  const maalBefore = dump(db, 'customer_maal_account'); const jamaBefore = dump(db, 'customer_jama_account');

  const r = alignProdData(db);

  assert.deepEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].map(status),
    ['paid', 'partially_paid', 'awaiting_payment', 'paid', 'paid', 'overdue', 'paid', 'paid', 'paid', 'paid']);
  ok('statuses: A paid · B partially paid · C stays awaiting · D manual paid stays · E partial→paid · F overdue stays · G zero total paid · H stored paid is NEVER lowered · I overpaid paid · J 100.40/100.40 paid');
  assert.deepEqual(r.statusChanges.map((c) => c.invoice_id).sort(), ['A', 'B', 'E', 'G', 'I', 'J']);
  ok('only the six invoices that were really out of line were changed');
  assert.equal(amount('customer', 'C1', 'B'), 600); assert.equal(amount('invoice_overdue', 'C1', 'C'), 1000); assert.equal(amount('customer', 'C1', 'A'), 0);
  assert.equal(amount('customer', 'C2', 'A'), 777); assert.equal(amount('other', 'C1', 'B'), 5); assert.equal(amount('customer', 'C1', null), 3);
  assert.equal(r.notificationsFixed, 3);
  ok('notifications: B 999→600 · C 1→1000 · paid A →0; another account\'s, another type\'s and a number-less notification untouched');
  const seq = (t) => one('SELECT last_number n FROM document_sequences WHERE doc_type = ?', t).n;
  assert.equal(seq('invoice'), 50); assert.equal(seq('quick_sale'), 10); assert.equal(seq('customer_order'), 7); assert.equal(seq('supplier_order'), 4);
  ok('counters: invoice 3→50, customer order 0→7, quick sale 10 and supplier order 4 not lowered');
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((x) => x.name);
  assert.deepEqual(r.tablesDropped.sort(), ['reusable_customer_order_numbers', 'reusable_invoice_numbers', 'reusable_supplier_order_numbers']);
  assert.deepEqual(r.tablesKept, ['reusable_quick_sale_numbers']); assert.ok(tables.includes('reusable_quick_sale_numbers') && tables.includes('migration_history'));
  assert.equal(one('SELECT COUNT(*) c FROM migration_history').c, 1);
  ok('legacy tables: three empty ones dropped, the one holding a row KEPT, migration_history untouched');
  assert.equal(dump(db, 'customer_maal_account'), maalBefore); assert.equal(dump(db, 'customer_jama_account'), jamaBefore);
  ok('ledger and payments byte-identical (v5 never touches money)');
  const again = alignProdData(db);
  assert.equal(again.statusChanges.length + again.notificationsFixed + again.sequencesRaised.length + again.tablesDropped.length, 0);
  ok('second run changes nothing (idempotent)');

  // an error inside the migration transaction leaves nothing half-done
  inv('K', 1000, 'awaiting_payment', [1000]);
  const tx = db.transaction(() => { alignProdData(db); throw new Error('boom'); });
  assert.throws(tx, /boom/); assert.equal(status('K'), 'awaiting_payment');
  ok('an error inside the transaction rolls the whole alignment back');
}

main().then(() => { console.log(`\nAll ${passed} checks passed.`); cleanup(0); }).catch((e) => { console.error('\n✖ FAILED:', (e && e.stack) || e); cleanup(1); });
function cleanup(code) { try { db.close(); } catch { /* ignore */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ } app.exit(code); }
