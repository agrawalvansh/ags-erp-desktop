// Integration test for CHG-026 part b: (1) the SUPPLIER ledger finds entries by row id + supplier, never by bill number,
// (2) the database triggers refresh themselves (an old definition is replaced at the next start).
// Real db.js + ipcHandlers.js inside Electron.   npm run test:integration:ledger-identity
const { app } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-it26b-')); app.setPath('userData', tmp);
const origLog = console.log; console.log = (...a) => { if (typeof a[0] === 'string' && a[0].startsWith('[DB]')) origLog(...a); };
const db = require(path.join(root, 'db.js')); console.log = origLog;
let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };

async function main() {
  assert.equal(db.dbError, null, String(db.dbError));
  const h = {}; require(path.join(root, 'ipcHandlers.js'))({ handle: (c, f) => { h[c] = f; } }, db);
  const call = (c, p) => h[c]({}, p);
  const run = (sql, ...a) => db.prepare(sql).run(...a);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  const count = (sql, ...a) => one(sql, ...a).c;

  for (const s of ['S1', 'S2']) run('INSERT INTO suppliers (supplier_id, name) VALUES (?, ?)', s, 'Supp ' + s);
  const sm = (sup, no, amt) => run('INSERT INTO supplier_maal_account (supplier_id, maal_date, maal_invoice_no, maal_amount, maal_remark) VALUES (?,?,?,?,?)', sup, '2026-05-10', no, amt, '');
  const sj = (sup, amt) => run("INSERT INTO supplier_jama_account (supplier_id, jama_date, jama_txn_type, jama_amount, jama_remark) VALUES (?,?,?,?,'')", sup, '2026-05-11', 'Cash', amt);
  const sRow = (sup, no, nth = 0) => all('SELECT id FROM supplier_maal_account WHERE supplier_id = ? AND maal_invoice_no = ? ORDER BY id', sup, no)[nth].id;
  // the same bill number "B-1" for two suppliers, "B-2" twice for one supplier
  sm('S1', 'B-1', 100); sm('S2', 'B-1', 200); sm('S1', 'B-2', 300); sm('S1', 'B-2', 400); sj('S1', 50); sj('S2', 60);
  const s2snap = JSON.stringify(all("SELECT * FROM supplier_maal_account WHERE supplier_id = 'S2'"));

  // 1. a bill number is not an identifier
  assert.ok((await call('suppliersMaal:delete', 'B-1')).error);
  assert.ok((await call('suppliersMaal:delete', { id: 'B-1', supplier_id: 'S1' })).error);
  assert.ok((await call('suppliersMaal:update', { id: 'B-1', supplier_id: 'S1', date: '2026-06-01', amount: 1 })).error);
  assert.equal(count('SELECT COUNT(*) c FROM supplier_maal_account'), 4);
  // 2. another supplier cannot change or delete the row
  assert.ok((await call('suppliersMaal:delete', { id: sRow('S2', 'B-1'), supplier_id: 'S1' })).error);
  assert.ok((await call('suppliersMaal:update', { id: sRow('S2', 'B-1'), supplier_id: 'S1', date: '2026-06-01', amount: 1 })).error);
  assert.equal(JSON.stringify(all("SELECT * FROM supplier_maal_account WHERE supplier_id = 'S2'")), s2snap);
  // 3. the right supplier: exactly one row, also when the same number is used twice by the same supplier
  assert.equal((await call('suppliersMaal:update', { id: sRow('S1', 'B-2', 0), supplier_id: 'S1', date: '2026-06-01', invoice_number: 'B-2', amount: 333, remark: 'x' })).success, true);
  assert.deepEqual(all("SELECT maal_amount a FROM supplier_maal_account WHERE maal_invoice_no = 'B-2' ORDER BY id").map((x) => x.a), [333, 400]);
  assert.equal((await call('suppliersMaal:delete', { id: sRow('S1', 'B-2', 1), supplier_id: 'S1' })).success, true);
  assert.deepEqual(all("SELECT maal_amount a FROM supplier_maal_account WHERE maal_invoice_no = 'B-2'").map((x) => x.a), [333]);
  // 3b. guard rail: id AND bill number must match; twins with the same number are never taken together
  sm('S1', 'T-7', 10); sm('S1', 'T-7', 20); sm('S1', 'T-7', 30);
  const twin = all("SELECT id FROM supplier_maal_account WHERE maal_invoice_no = 'T-7' ORDER BY id").map((x) => x.id);
  let g = await call('suppliersMaal:delete', { id: twin[1], supplier_id: 'S1', invoice_number: 'WRONG-NO' });
  assert.ok(g.error && /no longer matches/.test(g.error), JSON.stringify(g)); assert.equal(count("SELECT COUNT(*) c FROM supplier_maal_account WHERE maal_invoice_no = 'T-7'"), 3, 'wrong number deletes nothing');
  g = await call('suppliersMaal:delete', { id: twin[1], supplier_id: 'S1', invoice_number: ' T-7 ' });
  assert.equal(g.success, true, JSON.stringify(g));
  assert.deepEqual(all("SELECT id FROM supplier_maal_account WHERE maal_invoice_no = 'T-7' ORDER BY id").map((x) => x.id), [twin[0], twin[2]], 'exactly the chosen twin went; the other two with the same number stay');
  sj('S1', 77); const jt = one("SELECT id FROM supplier_jama_account WHERE jama_amount = 77").id;
  g = await call('supplierTransactions:delete', { id: jt, supplier_id: 'S1', txn_type: 'UPI' });
  assert.ok(g.error && /no longer matches/.test(g.error)); assert.equal(count('SELECT COUNT(*) c FROM supplier_jama_account WHERE id = ?', jt), 1);
  g = await call('supplierTransactions:delete', { id: jt, supplier_id: 'S1', txn_type: 'Cash' });
  assert.equal(g.success, true); assert.equal(count('SELECT COUNT(*) c FROM supplier_jama_account WHERE id = ?', jt), 0);
  run("DELETE FROM supplier_maal_account WHERE maal_invoice_no = 'T-7'");
  ok('supplier delete guard rail: a row goes only when its id AND its bill number (payment: id AND type) match; the twins with the same number stay');
  ok('supplier maal: update / delete need the row id and the supplier; a bill number or another supplier changes nothing; one of two equal numbers goes alone');

  // 4. supplier payments (jama): same rule
  const j1 = one("SELECT id FROM supplier_jama_account WHERE supplier_id = 'S1'").id; const j2 = one("SELECT id FROM supplier_jama_account WHERE supplier_id = 'S2'").id;
  assert.ok((await call('supplierTransactions:delete', { id: j2, supplier_id: 'S1' })).error);
  assert.ok((await call('supplierTransactions:update', { id: j2, supplier_id: 'S1', date: '2026-06-01', txn_type: 'Cash', amount: 1 })).error);
  assert.equal(one('SELECT jama_amount a FROM supplier_jama_account WHERE id = ?', j2).a, 60);
  assert.equal((await call('supplierTransactions:update', { id: j1, supplier_id: 'S1', date: '2026-06-01', txn_type: 'UPI', amount: 55, remark: '' })).success, true);
  assert.equal((await call('supplierTransactions:delete', { id: j1, supplier_id: 'S1' })).success, true);
  assert.equal(count('SELECT COUNT(*) c FROM supplier_jama_account'), 1);
  ok('supplier payments: wrong supplier changes nothing, the right supplier changes exactly that row');

  // 5. bulk delete: supplier required; ids only; other suppliers' rows and bill numbers named in the request are ignored
  assert.ok((await call('suppliers:bulkDeleteEntries', { maalIds: [], jamaIds: [] })).error);
  sm('S1', 'B-9', 1); sm('S1', 'B-9', 2);
  const mine = sRow('S1', 'B-9', 0); const theirs = sRow('S2', 'B-1');
  const r = await call('suppliers:bulkDeleteEntries', { supplier_id: 'S1', maalIds: [mine, theirs], maalInvoiceNos: ['B-1', 'B-9'], jamaIds: [j2] });
  assert.equal(r.success, true); assert.equal(r.deletedCount, 1, JSON.stringify(r));
  assert.equal(count("SELECT COUNT(*) c FROM supplier_maal_account WHERE supplier_id = 'S2'"), 1, 'S2 B-1 survives (named by id AND by number)');
  assert.equal(count("SELECT COUNT(*) c FROM supplier_maal_account WHERE maal_invoice_no = 'B-9'"), 1, 'the other B-9 of S1 survives (no delete by number)');
  assert.equal(one('SELECT jama_amount a FROM supplier_jama_account WHERE id = ?', j2).a, 60, 'S2 payment survives');
  ok('supplier bulk delete: needs the supplier; deletes only that supplier\'s rows by id; other suppliers\' rows and bill numbers in the request are ignored');

  // 6. the database triggers refresh themselves
  const { installLedgerGuards, GUARD_TRIGGER_NAMES } = require(path.join(root, 'shared', 'ledgerGuards.js'));
  db.prepare("INSERT INTO customers (customer_id, name) VALUES ('A', 'A'), ('B', 'B')").run();
  run("INSERT INTO invoices (invoice_id, customer_id, invoice_date, grand_total) VALUES ('E-1', 'A', '2026-05-10', 10)");
  const clash = () => run("INSERT INTO customer_maal_account (customer_id, maal_date, maal_invoice_no, maal_amount) VALUES ('B', '2026-05-10', 'E-1', 5)");
  assert.throws(clash, /another customer/);                                    // current definition works after startup
  run('DROP TRIGGER trg_cust_maal_number_clash_ins');                          // simulate an OLD / wrong definition in an existing database
  db.exec("CREATE TRIGGER trg_cust_maal_number_clash_ins BEFORE INSERT ON customer_maal_account WHEN 0 BEGIN SELECT RAISE(ABORT, 'stale'); END");
  clash(); run("DELETE FROM customer_maal_account WHERE customer_id = 'B'");   // the stale trigger lets the bad row in
  installLedgerGuards(db); installLedgerGuards(db);                            // "next start" (twice: idempotent)
  assert.throws(clash, /another customer/);
  assert.deepEqual(all("SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name").map((x) => x.name), [...GUARD_TRIGGER_NAMES].sort());
  ok('triggers: a stale definition is replaced by the current one at the next start; installing twice leaves exactly the two guards');
}

main().then(() => { console.log(`\nAll ${passed} checks passed.`); app.exit(0); }).catch((e) => { console.error('\n✖ FAILED:', e && e.stack || e); app.exit(1); });
