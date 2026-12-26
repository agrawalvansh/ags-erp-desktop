// PROD READINESS REPORT (CHG-025) — READ-ONLY. Never writes to any database.
// Runs every migration check (see "Verifying an upgrade yourself" in docs/migrations.md) against a database file and prints
// OK / INFO / ATTENTION / FAIL lines. Exit code 1 when a FAIL is found (so it can be used as a release gate).
//
//   $env:DB_PATH="C:\path\to\copy-of-erp.db"; npm run report:prod-readiness                       (look at one database)
//   $env:EXPECT_MIGRATED="1"; ...                                  (database is AFTER the migrations: expected states become FAIL)
//   $env:COMPARE_DB="C:\path\to\BEFORE.db"; ...                    (also compare DB_PATH (after) with this BEFORE copy)
//
// Always use a COPY of the live file. The files are opened with { readonly: true }.
// Runs inside Electron because better-sqlite3 is built for Electron's ABI.
const { app } = require('electron');
const path = require('path');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const { toMilli, roundToWhole, statusAfterTotalChange } = require(path.join(__dirname, '..', 'shared', 'invoiceTotals.js'));

const dbPath = process.env.DB_PATH || path.join(process.env.APPDATA || '', 'ags-erp', 'erp.db');
const cmpPath = process.env.COMPARE_DB || '';
const migrated = process.env.EXPECT_MIGRATED === '1' || !!cmpPath;
const db = new Database(dbPath, { readonly: true, fileMustExist: true });

const q = (sql, ...a) => db.prepare(sql).all(...a);
const one = (sql, ...a) => db.prepare(sql).get(...a);
const frac = (v) => v !== null && v !== undefined && toMilli(v) % 1000 !== 0;
const money = (n) => (Math.round(Number(n) * 1000) / 1000).toLocaleString('en-IN', { maximumFractionDigits: 3 });
const names = Object.fromEntries(q('SELECT customer_id, name FROM customers').map((c) => [c.customer_id, String(c.name).trim()]));
const who = (id) => `${names[id] || '?'} (${id})`;

const results = [];
// level: ok | info | attention | fail.   `bad` = the state is wrong; wrong means FAIL when the DB is expected to be migrated, else ATTENTION.
const add = (level, title, lines = []) => results.push({ level, title, lines });
const check = (bad, title, lines = [], badLevel) => add(bad ? (badLevel || (migrated ? 'fail' : 'attention')) : 'ok', title, bad ? lines : []);
const cap = (arr, n = 12) => (arr.length > n ? [...arr.slice(0, n), `… and ${arr.length - n} more`] : arr);

// ── 1. profile ────────────────────────────────────────────────────────────────
const ver = one('SELECT version FROM schema_version WHERE id = 1');
add('info', `Database ${dbPath}`, [`schema version ${ver ? ver.version : '(none)'}${migrated ? ' · mode: EXPECT MIGRATED' : ' · mode: before migration'}`]);
const integrity = db.pragma('integrity_check');
check(!(integrity.length === 1 && integrity[0].integrity_check === 'ok'), 'SQLite integrity_check', integrity.map((r) => r.integrity_check), 'fail');
const fk = db.pragma('foreign_key_check');
check(fk.length > 0, 'Foreign keys (no orphan rows)', cap(fk.map((r) => `${r.table} row ${r.rowid} → ${r.parent}`)), 'fail');
const counts = ['customers', 'suppliers', 'products', 'invoices', 'invoice_items', 'customer_maal_account', 'customer_jama_account', 'quick_sales', 'quick_sale_items', 'notifications']
  .map((t) => `${t}: ${one(`SELECT COUNT(*) c FROM ${t}`).c}`);
add('info', 'Row counts', [counts.join(' · ')]);
const legacy = q("SELECT name FROM sqlite_master WHERE type='table' AND (name LIKE 'reusable_%' OR name = 'migration_history')").map((r) => r.name);
add('info', 'Legacy tables still present (no code reads them)', legacy.length ? [legacy.join(', ')] : ['none']);
const { GUARD_TRIGGER_NAMES } = require(path.join(__dirname, '..', 'shared', 'ledgerGuards.js'));
const triggers = q("SELECT name FROM sqlite_master WHERE type='trigger'").map((r) => r.name);
const missingGuards = GUARD_TRIGGER_NAMES.filter((n) => !triggers.includes(n));
check(missingGuards.length > 0, 'Ledger guard triggers are installed (CHG-026; they are created when the app starts)', [`missing: ${missingGuards.join(', ')}`]);

// ── 2. ledger ↔ invoice identity (CHG-026 / CHG-028) ──────────────────────────
const clashes = q(`SELECT m.id, m.customer_id mc, m.maal_invoice_no n, m.maal_amount a, i.customer_id ic
                   FROM customer_maal_account m JOIN invoices i ON i.invoice_id = m.maal_invoice_no WHERE i.customer_id != m.customer_id`);
add(clashes.length ? 'attention' : 'ok', 'Ledger rows numbered like ANOTHER customer\'s invoice (the E-37 pattern)',
  cap(clashes.map((c) => `row ${c.id}: ${who(c.mc)} number "${c.n}" amount ${money(c.a)} — the invoice belongs to ${who(c.ic)}`)));
const noLedger = q(`SELECT i.invoice_id, i.customer_id FROM invoices i WHERE NOT EXISTS
                    (SELECT 1 FROM customer_maal_account m WHERE m.maal_invoice_no = i.invoice_id AND m.customer_id = i.customer_id)`);
check(noLedger.length > 0, 'Every invoice has a ledger row of its own customer', cap(noLedger.map((r) => `${r.invoice_id} ${who(r.customer_id)}`)));
const mismatch = q(`SELECT i.invoice_id, i.customer_id, i.grand_total t, m.maal_amount a FROM invoices i JOIN customer_maal_account m
                    ON m.maal_invoice_no = i.invoice_id AND m.customer_id = i.customer_id WHERE ABS(m.maal_amount - i.grand_total) > 0.0005`);
check(mismatch.length > 0, 'Ledger amount = invoice total (same customer)', cap(mismatch.map((r) => `${r.invoice_id} ${who(r.customer_id)} invoice ${money(r.t)} ledger ${money(r.a)}`)));
const dupLedger = q(`SELECT maal_invoice_no n, customer_id c, COUNT(*) k FROM customer_maal_account
                     WHERE maal_invoice_no IN (SELECT invoice_id FROM invoices) GROUP BY 1, 2 HAVING k > 1`);
check(dupLedger.length > 0, 'No invoice has two ledger rows for the same customer', dupLedger.map((r) => `${r.n} ${who(r.c)} ×${r.k}`));
const manual = one(`SELECT COUNT(*) c, COALESCE(SUM(maal_amount),0) s FROM customer_maal_account m WHERE NOT EXISTS (SELECT 1 FROM invoices i WHERE i.invoice_id = m.maal_invoice_no)`);
add('info', 'Manual ledger rows (number is not an invoice id) — left untouched', [`${manual.c} rows, total ${money(manual.s)}`]);
const shared = one(`SELECT COUNT(*) c FROM customer_maal_account y WHERE (SELECT COUNT(*) FROM customer_maal_account z WHERE z.maal_invoice_no = y.maal_invoice_no) > 1`).c;
const sharedAcross = one(`SELECT COUNT(*) c FROM (SELECT maal_invoice_no FROM customer_maal_account GROUP BY 1 HAVING COUNT(DISTINCT customer_id) > 1)`).c;
add(shared ? 'attention' : 'ok', 'Ledger rows that share their number with another row (why entries must be addressed by row id)', shared ? [`${shared} rows share a number; ${sharedAcross} numbers are used by different customers`] : []);

// ── 3. money ──────────────────────────────────────────────────────────────────
const targets = [['customer_maal_account', 'maal_amount'], ['customer_jama_account', 'jama_amount'], ['invoices', 'grand_total'], ['quick_sales', 'total']];
for (const [t, c] of targets) {
  const n = q(`SELECT ${c} v FROM ${t} WHERE ${c} IS NOT NULL`).filter((r) => frac(r.v)).length;
  check(n > 0, `Whole rupees: ${t}.${c}`, [`${n} value(s) still contain paise`]);
}
const frozen = [['invoice_items', 'selling_price'], ['invoices', 'packing'], ['invoices', 'freight'], ['invoices', 'riksha'], ['quick_sale_items', 'selling_price'],
  ['products', 'cost_price'], ['products', 'selling_price'], ['customer_order_items', 'selling_price'], ['supplier_order_items', 'cost_price'],
  ['supplier_maal_account', 'maal_amount'], ['supplier_jama_account', 'jama_amount']];
add('info', 'Decimals that are KEPT on purpose (old documents, rates, supplier side)',
  [frozen.map(([t, c]) => `${t}.${c}: ${q(`SELECT ${c} v FROM ${t} WHERE ${c} IS NOT NULL`).filter((r) => frac(r.v)).length}`).join(' · ')]);
const qs = q(`SELECT s.qs_id, s.total, ROUND(SUM(i.quantity * i.selling_price), 3) lines FROM quick_sales s JOIN quick_sale_items i ON i.qs_id = s.qs_id GROUP BY s.qs_id`)
  .filter((r) => Math.abs(r.total - r.lines) > 0.5);
check(qs.length > 0, 'Quick sale total = sum of its lines (± ₹0.50 rounding)', qs.map((r) => `${r.qs_id}: total ${money(r.total)}, lines ${money(r.lines)}`));
const payParas = q('SELECT id, customer_id, jama_date, jama_amount, linked_invoice_id FROM customer_jama_account').filter((r) => frac(r.jama_amount));
add(payParas.length ? (migrated ? 'fail' : 'info') : 'ok', `Payments containing paise (these are rounded together with their invoices) — ${payParas.length}`,
  cap(payParas.map((r) => `${who(r.customer_id)} ${r.jama_date} ${r.linked_invoice_id || 'no invoice'}: ${money(r.jama_amount)} → ${roundToWhole(r.jama_amount)}`), 60));

const zeroPay = payParas.filter((r) => roundToWhole(r.jama_amount) === 0);
add(zeroPay.length ? 'attention' : 'ok', 'Payments that would round to ₹0 (a ₹0 payment row stays in the ledger — decide whether to keep it)',
  zeroPay.map((r) => `${who(r.customer_id)} ${r.jama_date} ${r.linked_invoice_id || 'no invoice'}: ${money(r.jama_amount)}`));

// ── 4. invoice status (CHG-029) ───────────────────────────────────────────────
const paid = Object.fromEntries(q('SELECT linked_invoice_id id, SUM(jama_amount) p FROM customer_jama_account WHERE linked_invoice_id IS NOT NULL GROUP BY 1').map((r) => [r.id, r.p]));
const invoices = q('SELECT invoice_id, customer_id, invoice_date, grand_total, status FROM invoices');
const rank = { awaiting_payment: 0, overdue: 0, partially_paid: 1, paid: 2 };
const stale = [], manualPaid = [];
for (const i of invoices) {
  const want = statusAfterTotalChange({ grandTotal: i.grand_total, totalPaid: paid[i.invoice_id] || 0, currentStatus: i.status });
  if (want === i.status) continue;
  (rank[i.status] < rank[want] ? stale : manualPaid).push(`${who(i.customer_id)} ${i.invoice_id}: stored ${i.status}, payments say ${want}`);
}
check(stale.length > 0, 'Invoice status matches the linked payments (nothing is shown as less paid than it is)', cap(stale), migrated ? 'fail' : 'attention');
add(manualPaid.length ? 'info' : 'ok', 'Invoices stored as MORE paid than their linked payments (manual "paid" overwrite, or an overpayment case)', cap(manualPaid));
add('info', 'Status distribution', [Object.entries(invoices.reduce((m, i) => ((m[i.status] = (m[i.status] || 0) + 1), m), {})).map(([k, v]) => `${k}: ${v}`).join(' · ')]);

// ── 5. notifications, sequences, reminders ────────────────────────────────────
const badNotif = q("SELECT n.id, n.account_id, n.invoice_no, n.pending_amount p FROM notifications n JOIN invoices i ON i.invoice_id = n.invoice_no WHERE n.type IN ('customer','invoice_overdue')")
  .map((n) => ({ ...n, want: Math.max(0, one('SELECT grand_total g FROM invoices WHERE invoice_id = ?', n.invoice_no).g - (paid[n.invoice_no] || 0)) })).filter((n) => Math.abs(n.p - n.want) > 0.0005);
check(badNotif.length > 0, 'Notification amounts = invoice total − linked payments', badNotif.map((n) => `${who(n.account_id)} ${n.invoice_no}: ${money(n.p)} → ${money(n.want)}`));
const maxNum = (sql) => Math.max(0, ...q(sql).map((r) => parseInt(String(Object.values(r)[0]).replace(/\D+/g, ''), 10) || 0));
const seqChecks = [['invoice', "SELECT invoice_id FROM invoices"], ['quick_sale', "SELECT qs_id FROM quick_sales"], ['customer_order', "SELECT order_id FROM customer_orders"], ['supplier_order', "SELECT order_id FROM supplier_orders"]];
const seqBad = [];
for (const [type, sql] of seqChecks) {
  const row = one('SELECT last_number n FROM document_sequences WHERE doc_type = ?', type); const mx = maxNum(sql);
  if (!row || row.n < mx) seqBad.push(`${type}: counter ${row ? row.n : 'missing'}, highest existing id ${mx}`);
}
check(seqBad.length > 0, 'Document counters are not behind the highest existing number', seqBad, 'fail');
const remOn = one('SELECT COUNT(*) c FROM customers WHERE reminder_enabled = 1').c;
add(remOn ? 'attention' : 'ok', 'Customers with payment reminders switched ON (the reminder scan, CHG-031, is not fixed yet)', remOn ? [`${remOn} customer(s) — reminders would be overstated; do the CHG-031 fix first`] : []);

// ── 6. on hold / for information ──────────────────────────────────────────────
const over = invoices.filter((i) => (paid[i.invoice_id] || 0) > i.grand_total + 1);
add(over.length ? 'info' : 'ok', `Invoices paid more than their total by over ₹1 — ON HOLD, nothing is changed (${over.length}, excess ${money(over.reduce((s, i) => s + paid[i.invoice_id] - i.grand_total, 0))})`,
  cap(over.map((i) => `${who(i.customer_id)} ${i.invoice_id}: total ${money(i.grand_total)}, paid ${money(paid[i.invoice_id])}`)));
const bal = Object.fromEntries(q('SELECT c.customer_id id, COALESCE((SELECT SUM(maal_amount) FROM customer_maal_account WHERE customer_id = c.customer_id),0) - COALESCE((SELECT SUM(jama_amount) FROM customer_jama_account WHERE customer_id = c.customer_id),0) b FROM customers c').map((r) => [r.id, r.b]));
const settled = {};
for (const i of invoices) if (statusAfterTotalChange({ grandTotal: i.grand_total, totalPaid: paid[i.invoice_id] || 0, currentStatus: i.status }) !== 'paid' && i.status !== 'paid' && bal[i.customer_id] <= 0.5) (settled[i.customer_id] = settled[i.customer_id] || []).push(i.invoice_id);
const settledIds = Object.keys(settled);
add(settledIds.length ? 'info' : 'ok', `Accounts with balance ≤ ₹0.50 that still have unpaid invoices — candidates for the manual "paid" overwrite (${settledIds.length})${migrated ? '' : ' — before the migration this still includes invoices that whole-rupee rounding will settle'}`,
  cap(settledIds.map((c) => `${who(c)}: ${settled[c].join(', ')}`), 40));

// ── 7. compare with a BEFORE copy (migration rehearsal) ───────────────────────
if (cmpPath) {
  const before = new Database(cmpPath, { readonly: true, fileMustExist: true });
  const bq = (sql, ...a) => before.prepare(sql).all(...a);
  add('info', `Comparing against BEFORE copy ${cmpPath}`);
  const n = (d, t) => d.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;
  const cntBad = ['invoices', 'invoice_items', 'customer_maal_account', 'customer_jama_account', 'quick_sales', 'quick_sale_items', 'products', 'customers', 'suppliers']
    .filter((t) => n(before, t) !== n(db, t)).map((t) => `${t}: ${n(before, t)} → ${n(db, t)}`);
  check(cntBad.length > 0, 'No rows added or lost', cntBad);
  const hash = (d, t, cols) => crypto.createHash('sha256').update(JSON.stringify(d.prepare(`SELECT ${cols} FROM ${t} ORDER BY rowid`).all())).digest('hex');
  // invoice_items: the 2.8.0 migration v7 added four ad-hoc columns, so compare the columns the BEFORE copy has (the new ones are checked below)
  const same = [['invoice_items', 'id, invoice_id, product_code, quantity, selling_price'], ['invoices', 'invoice_id, customer_id, invoice_date, remark, packing, freight, riksha, invoice_time'], ['quick_sale_items', '*'], ['products', 'code, name, size, cost_price, selling_price, packing_type, is_deleted'],
    ['customer_order_items', '*'], ['supplier_order_items', '*'], ['supplier_maal_account', '*'], ['supplier_jama_account', '*'], ['suppliers', '*'], ['customers', '*']];
  const changedTables = same.filter(([t, c]) => hash(before, t, c) !== hash(db, t, c)).map(([t, c]) => `${t} (${c === '*' ? 'any column' : 'rate / charge / master columns'}) differs from the source`);
  check(changedTables.length > 0, 'Frozen data identical to the source (line items, rates, packing, quick-sale lines, products, supplier side)', changedTables);
  // 2.8.0 migration v7: invoice_items has the four ad-hoc columns, lost its foreign key to products, and every line that existed before is still a NORMAL line
  const iiCols = db.prepare('PRAGMA table_info(invoice_items)').all().map((c) => c.name);
  const iiMissing = ['product_name', 'product_size', 'packing_type', 'is_temporary'].filter((c) => !iiCols.includes(c));
  const iiFk = db.prepare('PRAGMA foreign_key_list(invoice_items)').all().map((f) => f.table);
  const iiBad = iiMissing.length ? [`missing columns: ${iiMissing.join(', ')}`] : [];
  if (iiFk.includes('products')) iiBad.push('still has a foreign key to products');
  if (!iiMissing.length) { const n = db.prepare("SELECT COUNT(*) c FROM invoice_items WHERE is_temporary != 0 OR product_name != '' OR product_size != '' OR packing_type != ''").get().c; if (n) iiBad.push(`${n} line(s) are flagged ad-hoc although they existed before the upgrade`); }
  check(iiBad.length > 0, 'invoice_items rebuilt by migration v7 (ad-hoc columns, no products foreign key, old lines still normal)', iiBad);
  // ledger rows: only an invoice's OWN row (same customer + number) may change, and by ≤ ₹0.50
  const bInv = Object.fromEntries(bq('SELECT invoice_id, customer_id FROM invoices').map((r) => [r.invoice_id, r.customer_id]));
  const aLedger = Object.fromEntries(q('SELECT id, customer_id, maal_invoice_no n, maal_amount a, maal_date, maal_remark FROM customer_maal_account').map((r) => [r.id, r]));
  const wrong = [];
  for (const b of bq('SELECT id, customer_id, maal_invoice_no n, maal_amount a, maal_date, maal_remark FROM customer_maal_account')) {
    const a = aLedger[b.id]; if (!a) continue;
    const own = bInv[b.n] === b.customer_id;
    const other = a.customer_id !== b.customer_id || a.n !== b.n || a.maal_date !== b.maal_date || a.maal_remark !== b.maal_remark;
    if (other || (!own && a.a !== b.a) || (own && Math.abs(a.a - b.a) > 0.5)) wrong.push(`row ${b.id} ${who(b.customer_id)} "${b.n}": ${money(b.a)} → ${money(a.a)}${own ? '' : '  (NOT an invoice row of this customer)'}`);
  }
  check(wrong.length > 0, 'Ledger: only invoices\' own rows changed, by at most ₹0.50 (no other customer\'s row touched)', wrong);
  const inv0 = Object.fromEntries(bq('SELECT invoice_id, grand_total FROM invoices').map((r) => [r.invoice_id, r.grand_total]));
  const moved = invoices.filter((i) => inv0[i.invoice_id] !== i.grand_total);
  const big = moved.filter((i) => Math.abs(i.grand_total - inv0[i.invoice_id]) > 0.5);
  check(big.length > 0, `Invoice totals: ${moved.length} changed, none by more than ₹0.50`, big.map((i) => `${i.invoice_id}: ${money(inv0[i.invoice_id])} → ${money(i.grand_total)}`));
  const pay0 = Object.fromEntries(bq('SELECT id, jama_amount, customer_id, jama_date, linked_invoice_id FROM customer_jama_account').map((r) => [r.id, r]));
  const payNow = q('SELECT id, jama_amount, customer_id, jama_date, linked_invoice_id FROM customer_jama_account');
  const payBad = payNow.filter((r) => { const b = pay0[r.id]; return !b || Math.abs(b.jama_amount - r.jama_amount) > 0.5 || b.customer_id !== r.customer_id || b.jama_date !== r.jama_date || b.linked_invoice_id !== r.linked_invoice_id; });
  check(payBad.length > 0, `Payments: ${payNow.filter((r) => pay0[r.id] && pay0[r.id].jama_amount !== r.jama_amount).length} rounded, nothing else changed (no re-linking)`, cap(payBad.map((r) => `payment ${r.id}`)));
  const dist = (d) => Object.entries(d.prepare('SELECT status, COUNT(*) c FROM invoices GROUP BY 1').all().reduce((m, r) => ((m[r.status] = r.c), m), {})).map(([k, v]) => `${k} ${v}`).join(' · ');
  add('info', 'Invoice status before → after', [dist(before), '→', dist(db)]);
  before.close();
}

// ── output ────────────────────────────────────────────────────────────────────
const tag = { ok: '  OK        ', info: '  INFO      ', attention: '  ATTENTION ', fail: '  FAIL      ' };
const out = results.map((r) => tag[r.level] + r.title + (r.lines.length ? '\n' + r.lines.map((l) => '               ' + l).join('\n') : ''));
const tally = results.reduce((m, r) => ((m[r.level] = (m[r.level] || 0) + 1), m), {});
out.push('', `Summary: ${tally.ok || 0} OK · ${tally.info || 0} info · ${tally.attention || 0} attention · ${tally.fail || 0} FAIL`);
console.log(out.join('\n'));
db.close();
app.exit(tally.fail ? 1 : 0);
