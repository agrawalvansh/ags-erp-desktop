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
//   f  (2.8.0, ad-hoc invoice lines) a v6 database with real-shaped invoice_items (fractional quantities, a line of a deleted product)
//      runs v7: every row identical INCLUDING its storage type, the foreign key to products is gone, the four ad-hoc columns exist
//      and are empty, a permanent backup copy is left, an ad-hoc line with an unknown code can be inserted
//   g  the dev-machine case: a database that already says "v7" but still has the OLD invoice_items is healed (rebuilt) at start-up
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
    iiCols: cols('invoice_items'),
    iiFk: db.prepare('PRAGMA foreign_key_list(invoice_items)').all().map((f) => f.table),
    iiRows: db.prepare('SELECT id, invoice_id, product_code, quantity, typeof(quantity) tq, selling_price, typeof(selling_price) tp, product_name, product_size, packing_type, is_temporary FROM invoice_items ORDER BY id').all(),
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
  const II_NEW = ['product_name', 'product_size', 'packing_type', 'is_temporary'];
  // invoice_items exactly as 2.7.x had it (foreign key to products) + real-shaped rows, built on top of a fresh database
  const OLD_II = `CREATE TABLE invoice_items (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_id TEXT NOT NULL, product_code TEXT NOT NULL,
    quantity INTEGER NOT NULL, selling_price REAL NOT NULL, FOREIGN KEY(invoice_id) REFERENCES invoices(invoice_id), FOREIGN KEY(product_code) REFERENCES products(code))`;
  const oldInvoiceItems = (d, version) => {
    d.pragma('foreign_keys = OFF');
    d.exec('DROP TABLE invoice_items'); d.exec(OLD_II); d.exec('CREATE INDEX IF NOT EXISTS idx_invoice_items ON invoice_items(invoice_id)');
    d.prepare('UPDATE schema_version SET version = ? WHERE id = 1').run(version);
    d.prepare("INSERT INTO customers (customer_id, name) VALUES ('AGS-C-1', 'Old Customer')").run();
    d.prepare("INSERT INTO products (code, name, size, selling_price, is_deleted) VALUES ('rice-1kg', 'Rice', '1 Kg', 50, 0), ('gone-1l', 'Gone', '1 L', 70, 1)").run();
    d.prepare("INSERT INTO invoices (invoice_id, customer_id, invoice_date, grand_total) VALUES ('E-1', 'AGS-C-1', '2026-11-01', 400), ('E-2', 'AGS-C-1', '2026-11-02', 20)").run();
    const ins = d.prepare('INSERT INTO invoice_items (invoice_id, product_code, quantity, selling_price) VALUES (?, ?, ?, ?)');
    ins.run('E-1', 'rice-1kg', 2.5, 55); ins.run('E-1', 'gone-1l', 3, 12.5); ins.run('E-1', 'rice-1kg', 0.125, 8); ins.run('E-2', 'rice-1kg', 1, 20);
    d.pragma('foreign_keys = ON');
    return d.prepare('SELECT id, invoice_id, product_code, quantity, typeof(quantity) tq, selling_price, typeof(selling_price) tp FROM invoice_items ORDER BY id').all();
  };
  const sameOldColumns = (rows, before) => JSON.stringify(rows.map(({ id, invoice_id, product_code, quantity, tq, selling_price, tp }) => ({ id, invoice_id, product_code, quantity, tq, selling_price, tp }))) === JSON.stringify(before);
  const has = (cols, list) => list.every((c) => cols.includes(c));

  try {
    // a ── brand-new empty database
    const A = mk('fresh');
    let r = start(A);
    assert.equal(r.dbError, null, String(r.dbError)); assert.equal(r.version, 7);
    assert.ok(has(r.qsCols, NEW), 'quick_sales has the 3 new columns: ' + r.qsCols);
    assert.ok(has(r.iiCols, II_NEW), 'invoice_items has the 4 ad-hoc columns: ' + r.iiCols);
    assert.deepEqual(r.iiFk, ['invoices'], 'invoice_items has NO foreign key to products: ' + r.iiFk);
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

    // f ── a v6 database with real-shaped invoice lines: v7 rebuilds invoice_items and loses nothing
    const F = mk('v6-items'); fs.copyFileSync(path.join(A, 'erp.db'), path.join(F, 'erp.db'));
    let beforeF;
    withDb(F, (d) => { for (const c of NEW) d.exec(`ALTER TABLE quick_sales DROP COLUMN ${c}`); beforeF = oldInvoiceItems(d, 6); });
    assert.equal(beforeF.length, 4); assert.deepEqual(beforeF.map((x) => x.tq), ['real', 'integer', 'real', 'integer'], 'fixture: fractional quantities are REAL in the INTEGER column');
    r = start(F);
    assert.equal(r.dbError, null, String(r.dbError)); assert.equal(r.version, 7);
    assert.equal(r.iiRows.length, 4, 'every line is still there');
    assert.ok(sameOldColumns(r.iiRows, beforeF), 'id / invoice / product / quantity / rate AND their storage types are identical: ' + JSON.stringify(r.iiRows));
    assert.ok(has(r.iiCols, II_NEW)); assert.deepEqual(r.iiFk, ['invoices']);
    assert.ok(r.iiRows.every((x) => x.is_temporary === 0 && x.product_name === '' && x.product_size === '' && x.packing_type === ''), 'existing lines are normal lines');
    assert.ok(r.dbLines.some((l) => /invoice_items rebuilt \(4 row\(s\) verified identical\)/.test(l)), r.dbLines.join(' | '));
    const filesF = listing(F);
    assert.equal(filesF.filter((f) => /^erp\.db\.backup-v7-\d+$/.test(f)).length, 1, 'a permanent backup copy is left next to the file: ' + filesF);
    assert.ok(!filesF.includes('erp.db.pre-migration'), 'the temporary copy is removed after success');
    // the permanent backup is a real, usable v6 database: version 6, the old invoice lines identical, none of the v7 changes in it
    const BK = mk('v7-backup'); fs.copyFileSync(path.join(F, filesF.find((f) => /^erp\.db\.backup-v7-\d+$/.test(f))), path.join(BK, 'erp.db'));
    withDb(BK, (d) => {
      assert.equal(d.prepare('SELECT version v FROM schema_version WHERE id = 1').get().v, 6, 'the backup still says v6');
      assert.ok(!d.prepare('PRAGMA table_info(invoice_items)').all().some((c) => c.name === 'is_temporary'), 'the backup has the OLD invoice_items');
      assert.ok(!d.prepare('PRAGMA table_info(quick_sales)').all().some((c) => NEW.includes(c.name)), 'the backup has no v7 quick-sale columns');
      const kept = d.prepare('SELECT id, invoice_id, product_code, quantity, typeof(quantity) tq, selling_price, typeof(selling_price) tp FROM invoice_items ORDER BY id').all();
      assert.ok(sameOldColumns(kept, beforeF), 'the backup holds every invoice line exactly as before (values and storage types)');
      assert.equal(d.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    });
    withDb(F, (d) => {
      d.pragma('foreign_keys = ON');
      assert.equal(d.prepare('PRAGMA integrity_check').get().integrity_check, 'ok'); assert.equal(d.prepare('PRAGMA foreign_key_check').all().length, 0);
      // the point of the change: an ad-hoc line whose code is in NO table is accepted by the database
      d.prepare("INSERT INTO invoice_items (invoice_id, product_code, quantity, selling_price, product_name, is_temporary) VALUES ('E-2', 'hand-typed', 1, 9, 'Hand Typed', 1)").run();
      assert.equal(d.prepare("SELECT id FROM invoice_items WHERE product_code = 'hand-typed'").get().id > Math.max(...beforeF.map((x) => x.id)), true, 'AUTOINCREMENT continues after the old maximum');
      // and the foreign key to the INVOICE is still enforced
      assert.throws(() => d.prepare("INSERT INTO invoice_items (invoice_id, product_code, quantity, selling_price) VALUES ('E-NOPE', 'rice-1kg', 1, 1)").run(), /FOREIGN KEY/);
    });
    ok('f: a v6 database with fractional quantities and a deleted-product line: v7 keeps every invoice line identical (values and storage types), drops the products foreign key, keeps the invoice one, leaves a permanent backup');

    // g ── the dev-machine case: already "v7" but still the old invoice_items -> healed at start-up (version >= latest + a missing column)
    const G = mk('v7-old-items'); fs.copyFileSync(path.join(A, 'erp.db'), path.join(G, 'erp.db'));
    let beforeG; withDb(G, (d) => { beforeG = oldInvoiceItems(d, 7); });
    r = start(G);
    assert.equal(r.dbError, null, String(r.dbError)); assert.equal(r.version, 7);
    assert.ok(r.dbLines.some((l) => /resetting to 0/.test(l)), 'the safety net notices the missing columns: ' + r.dbLines.join(' | '));
    assert.ok(sameOldColumns(r.iiRows, beforeG) && has(r.iiCols, II_NEW) && r.iiFk.join() === 'invoices');
    ok('g: a database that already says v7 but still has the old invoice_items is rebuilt at start-up (every line identical)');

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
