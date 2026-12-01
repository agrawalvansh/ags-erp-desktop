// Integration test for CHG-012: customer + supplier order handlers keep 3-decimal quantities exactly,
// store whole-rupee rates / advances as sent, and reject zero / negative / non-numeric values.
// Real db.js + ipcHandlers.js inside Electron.   npm run test:integration:orders
const { app } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-it12-')); app.setPath('userData', tmp);
const origLog = console.log; console.log = (...a) => { if (typeof a[0] === 'string' && a[0].startsWith('[DB]')) origLog(...a); };
const db = require(path.join(root, 'db.js')); console.log = origLog;
let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };

async function main() {
  assert.equal(db.dbError, null, String(db.dbError));
  const h = {}; require(path.join(root, 'ipcHandlers.js'))({ handle: (c, f) => { h[c] = f; } }, db);
  const call = (c, p) => h[c]({}, p);

  db.prepare("INSERT INTO customers (customer_id, name) VALUES ('c-t', 'Cust T')").run();
  db.prepare("INSERT INTO suppliers (supplier_id, name) VALUES ('s-t', 'Supp T')").run();

  const SIDES = [
    { label: 'customer', prefix: 'cusOrders', party: { customer_id: 'c-t' }, rate: 'selling_price', items: 'customer_order_items', jama: 'customer_jama_account', seq: 'customer_order' },
    { label: 'supplier', prefix: 'supOrders', party: { supplier_id: 's-t' }, rate: 'cost_price', items: 'supplier_order_items', jama: 'supplier_jama_account', seq: 'supplier_order' },
  ];

  for (const S of SIDES) {
    const line = (quantity, rate, extra = {}) => ({ product_code: null, product_name: 'Adhoc', quantity, [S.rate]: rate, is_temporary: 1, ...extra });
    const create = (items, extra = {}) => call(`${S.prefix}:create`, { ...S.party, order_date: '2026-11-02', items, ...extra });
    const stored = (id) => db.prepare(`SELECT quantity, ${S.rate} AS rate FROM ${S.items} WHERE order_id = ? ORDER BY id`).all(id);

    // 1. a 3-decimal quantity is stored exactly (0.125 used to become 0.13 on the screens)
    let r = await create([line(0.125, 80), line(2.5, 40), line(0.375, 10)]);
    assert.equal(r.success, true, JSON.stringify(r));
    assert.deepEqual(stored(r.order_id).map((x) => x.quantity), [0.125, 2.5, 0.375]);
    assert.deepEqual(stored(r.order_id).map((x) => x.rate), [80, 40, 10]);
    ok(`${S.label}: quantities 0.125 / 2.5 / 0.375 and whole rates stored exactly`);

    // 2. get returns them unchanged, update replaces them and keeps 3 decimals
    const got = await call(`${S.prefix}:get`, r.order_id); assert.equal(got.items[0].quantity, 0.125);
    const upd = await call(`${S.prefix}:update`, { id: r.order_id, ...S.party, order_date: '2026-11-02', items: [line(1.005, 100)] });
    assert.equal(upd.success, true, JSON.stringify(upd));
    assert.deepEqual(stored(r.order_id).map((x) => x.quantity), [1.005]);
    ok(`${S.label}: get / update keep 3-decimal quantity (1.005)`);

    // 3. advance payment -> one ledger row with the whole amount; update changes it; zero removes it
    r = await create([line(1, 50)], { payment_amount: 1500, payment_type: 'Cash' });
    const jama = () => db.prepare(`SELECT jama_amount a FROM ${S.jama} WHERE jama_remark = ?`).all(`Order ${r.order_id}`).map((x) => x.a);
    assert.deepEqual(jama(), [1500]);
    await call(`${S.prefix}:update`, { id: r.order_id, ...S.party, order_date: '2026-11-02', items: [line(1, 50)], payment_amount: 2000 });
    assert.deepEqual(jama(), [2000]);
    await call(`${S.prefix}:update`, { id: r.order_id, ...S.party, order_date: '2026-11-02', items: [line(1, 50)], payment_amount: 0 });
    assert.deepEqual(jama(), []);
    ok(`${S.label}: advance 1500 -> 2000 -> removed (ledger row follows)`);

    // 4. rate may be empty (rate is optional on orders)
    r = await create([line(3, ''), line(2, null)]); assert.equal(r.success, true, JSON.stringify(r));
    ok(`${S.label}: empty rate allowed`);

    // 5. invalid values rejected: nothing created, number not consumed
    const seq = () => db.prepare(`SELECT last_number n FROM document_sequences WHERE doc_type = ?`).get(S.seq).n;
    const before = seq();
    const bad = [[line(0, 5)], [line(-1, 5)], [line('abc', 5)], [line('', 5)], [line(NaN, 5)], [line(1, -5)], [line(1, 'x')]];
    for (const items of bad) { const e = await create(items); assert.ok(e.error, `expected error for ${JSON.stringify(items)}`); }
    for (const pay of [-100, 'abc']) { const e = await create([line(1, 5)], { payment_amount: pay }); assert.ok(e.error, `expected error for payment ${pay}`); }
    const eu = await call(`${S.prefix}:update`, { id: r.order_id, ...S.party, order_date: '2026-11-02', items: [line(0, 5)] }); assert.ok(eu.error);
    assert.equal(seq(), before);
    assert.equal((await call(`${S.prefix}:get`, r.order_id)).items.length, 2, 'rejected update must not change the order');
    ok(`${S.label}: zero / negative / text quantity, bad rate, negative or text advance rejected; nothing created or changed; number not consumed`);
  }

  console.log(`\nAll ${passed} checks passed.`);
}
main().then(() => cleanup(0)).catch((e) => { console.error('\n✖ FAILED:', (e && e.stack) || e); cleanup(1); });
function cleanup(code) { try { db.close(); } catch { /* ignore */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ } app.exit(code); }
