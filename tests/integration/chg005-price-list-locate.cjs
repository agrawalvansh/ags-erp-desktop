// Integration test for CHG-005: products:locate must agree with products:getAll for every product,
// every sort, every page size and with a search — and pages must never repeat or skip a row.
// Real db.js + ipcHandlers.js inside Electron on a throw-away folder.   npm run test:integration:price-list
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-it5-'));
app.setPath('userData', tmp);
const origLog = console.log;
console.log = (...a) => { if (typeof a[0] === 'string' && a[0].startsWith('[DB]')) origLog(...a); };
const db = require(path.join(root, 'db.js'));
console.log = origLog;
let passed = 0;
const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };

async function main() {
  assert.equal(db.dbError, null, String(db.dbError));
  const handlers = {};
  require(path.join(root, 'ipcHandlers.js'))({ handle: (ch, fn) => { handlers[ch] = fn; } }, db);
  const call = (ch, p) => handlers[ch]({}, p);

  // 63 products; many share the SAME name (ties) and the same price (ties); one soft-deleted
  const ins = db.prepare('INSERT INTO products (code,name,size,cost_price,selling_price,packing_type,is_deleted) VALUES (?,?,?,?,?,?,0)');
  const names = ['Steel Plate', 'Copper Jug', 'Brass Lamp', 'Glass Bowl', 'Steel Plate'];
  for (let i = 0; i < 63; i++) ins.run(`code-${String(i).padStart(3, '0')}`, names[i % 4] + (i % 9 === 0 ? ' Large' : ''), `${i % 7} No`, 0, 100 + (i % 5) * 10, 'Pc');
  db.prepare("INSERT INTO products (code,name,size,selling_price,is_deleted) VALUES ('code-deleted','Steel Plate','1',5,1)").run();

  const sorts = [
    ['name', 'ASC'], ['name', 'DESC'], ['selling_price', 'ASC'], ['selling_price', 'DESC'], ['size', 'ASC'], ['code', 'DESC'], [undefined, undefined],
  ];
  for (const [sortBy, sortDir] of sorts) {
    for (const limit of [25, 10, 7]) {
      // 1) pages together contain every product exactly once (no repeat, no skip — ties included)
      const seen = [];
      let page = 1, total = null;
      for (;;) {
        const r = await call('products:getAll', { page, limit, sortBy, sortDir });
        total = r.total;
        seen.push(...r.data.map((x) => x.code));
        if (seen.length >= total) break;
        page++;
      }
      assert.equal(seen.length, 63); assert.equal(new Set(seen).size, 63, `duplicates with ${sortBy}/${limit}`);
      // 2) locate(code) == the page getAll actually returns that code on
      for (let i = 0; i < seen.length; i += 1) {
        const r = await call('products:locate', { code: seen[i], limit, sortBy, sortDir });
        assert.equal(r.found, true);
        assert.equal(r.page, Math.floor(i / limit) + 1, `${seen[i]} ${sortBy}/${sortDir}/${limit}: expected page ${Math.floor(i / limit) + 1}, got ${r.page}`);
        assert.equal(r.index, i);
      }
    }
  }
  ok('7 sort orders x 3 page sizes: pages never repeat/skip a row (ties included) and locate() == real page for all 63 products');

  // search: locate honours the search, and returns not-found when the code is not in the result set
  const s1 = await call('products:getAll', { page: 1, limit: 10, search: 'Copper', sortBy: 'name', sortDir: 'ASC' });
  const target = s1.data[s1.data.length - 1].code;
  const loc = await call('products:locate', { code: target, limit: 10, search: 'Copper', sortBy: 'name', sortDir: 'ASC' });
  assert.equal(loc.found, true); assert.equal(loc.page, 1);
  const miss = await call('products:locate', { code: 'code-000', limit: 10, search: 'Copper', sortBy: 'name', sortDir: 'ASC' });
  assert.equal(miss.found, false);
  ok('search respected; product outside the search -> found:false (UI then clears the search)');

  // limit null ("All") -> everything on page 1
  const all = await call('products:locate', { code: 'code-062', limit: null, sortBy: 'name', sortDir: 'ASC' });
  assert.equal(all.found, true); assert.equal(all.page, 1);
  ok('"All" rows per page -> page 1');

  // soft-deleted and unknown / missing
  assert.equal((await call('products:locate', { code: 'code-deleted', limit: 25, sortBy: 'name', sortDir: 'ASC' })).found, false);
  assert.equal((await call('products:locate', { code: 'nope', limit: 25 })).found, false);
  assert.ok((await call('products:locate', {})).error);
  ok('soft-deleted / unknown code -> found:false, missing code -> error message');

  // an edit that changes the sort position moves the page, and locate follows
  db.prepare("UPDATE products SET name='Aaa First' WHERE code='code-062'").run();
  const moved = await call('products:locate', { code: 'code-062', limit: 25, sortBy: 'name', sortDir: 'ASC' });
  assert.equal(moved.page, 1); assert.equal(moved.index, 0);
  ok('renamed product that sorts first -> page 1, index 0');

  // allow-list holds: a bad sortBy can not inject SQL, falls back to unsorted
  const bad = await call('products:locate', { code: 'code-001', limit: 25, sortBy: 'name; DROP TABLE products', sortDir: 'ASC' });
  assert.equal(bad.found, true);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM products').get().c, 64);
  ok('sortBy outside the allow-list is ignored (no injection)');

  console.log(`\nAll ${passed} checks passed.`);
}
main().then(() => cleanup(0)).catch((e) => { console.error('\n✖ FAILED:', (e && e.stack) || e); cleanup(1); });
function cleanup(code) {
  try { db.close(); } catch { /* ignore */ }
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  app.exit(code);
}
