// Integration test for the 2.8.0 clean-up + migration v7 ("quick sales: optional customer name / mobile / address").
// The REAL db.js is started in a separate Electron process for every scenario (db.js runs when it is required, so one process can
// only start it once). Nothing outside the temporary folders is touched.
//   npm run test:integration:startup
//
// What it proves:
//   a  a brand-new empty database gets the final layout (v1's two order-item columns now live in CREATE TABLE) and v7
//   b  starting again changes nothing (no new files either)
//   c  a database that is at v6 (what the shop has) runs ONLY v7: data kept, details empty, NO erp.db.backup-v* copy
//   d  a database older than v6 (version 3, or version 0 that already holds data) is REFUSED with a clear message and the file
//      stays byte-for-byte as it was (nothing created, nothing migrated)
//   e  a v7 database that lost a column heals itself
const { app } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os'); const crypto = require('crypto');
const { spawnSync } = require('child_process');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..', '..');

// ─────────────────────────── CHILD: start the real db.js and report ───────────────────────────
if (process.env.AGS_CHILD_DIR) {
  const dir = process.env.AGS_CHILD_DIR;
  app.setPath('userData', dir);
  const dbLines = []; const origLog = console.log;
  console.log = (...a) => { if (typeof a[0] === 'string' && a[0].startsWith('[DB')) dbLines.push(a.join(' ')); };
  const db = require(path.join(root, 'db.js'));
  console.log = origLog;
  const cols = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  const out = {
    dbError: db.dbError ? String(db.dbError) : null,
    version: db.prepare('SELECT version FROM schema_version WHERE id = 1').get().version,
    qsCols: cols('quick_sales'), coiCols: cols('customer_order_items'), soiCols: cols('supplier_order_items'),
    qs: db.prepare('SELECT * FROM quick_sales').all(),
    dbLines,
  };
  try { db.close(); } catch { /* ignore */ }
  process.stdout.write('RESULT ' + JSON.stringify(out) + '\n');
  app.exit(0);
} else {
  // ─────────────────────────── PARENT: build the fixtures and judge ───────────────────────────
  const Database = require('better-sqlite3');
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-it35-'));
  let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };
  const mk = (name) => { const d = path.join(tmpRoot, name); fs.mkdirSync(d); return d; };
  const listing = (d) => fs.readdirSync(d).sort();
  const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  const start = (dir) => {
    const r = spawnSync(process.execPath, [__filename], { env: { ...process.env, AGS_CHILD_DIR: dir }, encoding: 'utf8', timeout: 90000 });
    const line = String(r.stdout || '').split(/\r?\n/).find((l) => l.startsWith('RESULT '));
    assert.ok(line, 'the child did not report. stderr: ' + String(r.stderr || '').slice(0, 600));
    return JSON.parse(line.slice(7));
  };
  const withDb = (dir, fn) => { const d = new Database(path.join(dir, 'erp.db')); try { return fn(d); } finally { d.close(); } };
  const NEW = ['customer_name', 'customer_mobile', 'customer_address'];
  const has = (cols, list) => list.every((c) => cols.includes(c));

  try {
    // a ── brand-new empty database
    const A = mk('fresh');
    let r = start(A);
    assert.equal(r.dbError, null, String(r.dbError)); assert.equal(r.version, 7);
    assert.ok(has(r.qsCols, NEW), 'quick_sales has the 3 new columns: ' + r.qsCols);
    assert.ok(r.coiCols.includes('selling_price'), 'customer_order_items.selling_price (was migration v1)');
    assert.ok(r.soiCols.includes('cost_price'), 'supplier_order_items.cost_price (was migration v1)');
    assert.equal(listing(A).filter((f) => /backup/.test(f)).length, 0);
    ok('a: a brand-new database starts clean at v7 with every column (incl. the two that migration v1 used to add)');

    // b ── second start is a no-op
    const filesBefore = listing(A).join(',');
    r = start(A);
    assert.equal(r.dbError, null); assert.equal(r.version, 7); assert.equal(listing(A).join(','), filesBefore);
    assert.ok(!r.dbLines.some((l) => /Running \d+ pending migration/.test(l)), 'no migration on the second start: ' + r.dbLines.join(' | '));
    ok('b: starting again runs no migration and leaves no new file');

    // c ── the shop's database: version 6, quick_sales WITHOUT the new columns, real-looking data
    const C = mk('v6'); fs.copyFileSync(path.join(A, 'erp.db'), path.join(C, 'erp.db'));
    withDb(C, (d) => {
      for (const c of NEW) d.exec(`ALTER TABLE quick_sales DROP COLUMN ${c}`);
      d.prepare('UPDATE schema_version SET version = 6 WHERE id = 1').run();
      d.prepare("INSERT INTO customers (customer_id, name, address, mobile) VALUES ('AGS-C-1', 'Old Customer', 'Pune', '9999999999')").run();
      d.prepare("INSERT INTO quick_sales (qs_id, qs_date, total, remark) VALUES ('QS-1', '2026-11-20', 250, 'kept')").run();
      d.prepare("INSERT INTO quick_sale_items (qs_id, product_code, product_name, quantity, selling_price, is_temporary) VALUES ('QS-1', NULL, 'Adhoc', 2, 125, 1)").run();
    });
    assert.ok(!has(withDb(C, (d) => d.prepare('PRAGMA table_info(quick_sales)').all().map((x) => x.name)), NEW), 'fixture really lacks the columns');
    r = start(C);
    assert.equal(r.dbError, null, String(r.dbError)); assert.equal(r.version, 7);
    assert.ok(has(r.qsCols, NEW));
    assert.equal(r.qs.length, 1); assert.equal(r.qs[0].qs_id, 'QS-1'); assert.equal(r.qs[0].total, 250); assert.equal(r.qs[0].remark, 'kept');
    assert.deepEqual([r.qs[0].customer_name, r.qs[0].customer_mobile, r.qs[0].customer_address], ['', '', '']);
    assert.equal(withDb(C, (d) => d.prepare('SELECT COUNT(*) c FROM customers').get().c), 1);
    assert.equal(withDb(C, (d) => d.prepare('SELECT COUNT(*) c FROM quick_sale_items').get().c), 1);
    const migLines = r.dbLines.filter((l) => /Migration v\d+/.test(l));
    assert.equal(migLines.length, 1, 'exactly one migration step ran: ' + migLines.join(' | ')); assert.match(migLines[0], /Migration v7/);
    // a file that is merely one version behind is NOT reset to 0 (that reset is only for a file claiming to be up to date)
    assert.ok(r.dbLines.some((l) => /Running 1 pending migration\(s\) from v6/.test(l)), 'upgrade starts from v6, not v0: ' + r.dbLines.join(' | '));
    assert.ok(!r.dbLines.some((l) => /resetting to 0/.test(l)), 'no version reset for a file that is just behind');
    assert.ok(!listing(C).some((f) => /backup-v/.test(f) || /pre-migration/.test(f)), 'no erp.db.backup-v* / .pre-migration left: ' + listing(C));
    ok('c: a v6 database (the shop) runs ONLY v7 — data kept, details empty, no permanent backup copy, no old migration re-run');

    // d ── older than v6: refused, file untouched
    for (const [label, prep] of [
      ['version 3 with data', (d) => { d.prepare('UPDATE schema_version SET version = 3 WHERE id = 1').run(); d.prepare("INSERT INTO customers (customer_id, name) VALUES ('AGS-C-1', 'Old')").run(); }],
      ['version 0 that already holds data', (d) => { d.prepare('UPDATE schema_version SET version = 0 WHERE id = 1').run(); d.prepare("INSERT INTO invoices (invoice_id, customer_id, invoice_date, grand_total) VALUES ('E-1', 'AGS-C-1', '2026-01-01', 10)").run(); }],
    ]) {
      const D = mk('old-' + label.replace(/\W+/g, '-')); fs.copyFileSync(path.join(A, 'erp.db'), path.join(D, 'erp.db'));
      withDb(D, (d) => { d.pragma('foreign_keys = OFF'); prep(d); });
      const hashBefore = sha(path.join(D, 'erp.db')); const filesBeforeD = listing(D).join(',');
      r = start(D);
      assert.ok(r.dbError && /older version/i.test(r.dbError) && /2\.7\.1/.test(r.dbError), label + ': ' + r.dbError);
      assert.equal(sha(path.join(D, 'erp.db')), hashBefore, label + ': the file must be byte-identical');
      assert.equal(listing(D).join(','), filesBeforeD, label + ': no new file');
      assert.ok(!r.dbLines.some((l) => /Migration v/.test(l)), label + ': no migration attempted');
    }
    ok('d: a database older than v6 (version 3, or version 0 that holds data) is refused with "open it with 2.7.1 first" — file byte-identical, nothing created or migrated');

    // d2 ── an empty file with version 0 is just a new database
    const D2 = mk('empty-v0'); fs.copyFileSync(path.join(A, 'erp.db'), path.join(D2, 'erp.db'));
    withDb(D2, (d) => d.prepare('UPDATE schema_version SET version = 0 WHERE id = 1').run());
    r = start(D2); assert.equal(r.dbError, null, String(r.dbError)); assert.equal(r.version, 7);
    ok('d2: version 0 with no data is treated as a new database (not refused)');

    // e ── a v7 database that lost a column heals itself
    const E = mk('v7-missing'); fs.copyFileSync(path.join(A, 'erp.db'), path.join(E, 'erp.db'));
    withDb(E, (d) => d.exec('ALTER TABLE quick_sales DROP COLUMN customer_mobile'));
    r = start(E);
    assert.equal(r.dbError, null, String(r.dbError)); assert.ok(has(r.qsCols, NEW)); assert.equal(r.version, 7);
    ok('e: a v7 database with a missing column is repaired at start-up');

    console.log(`\nAll ${passed} checks passed.`);
    cleanup(0);
  } catch (e) {
    console.error('\n✖ FAILED:', (e && e.stack) || e);
    cleanup(1);
  }
  function cleanup(code) { try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch { /* ignore */ } app.exit(code); }
}
