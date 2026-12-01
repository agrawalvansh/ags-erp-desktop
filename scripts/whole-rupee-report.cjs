// READ-ONLY dry-run report for the whole-rupee clean-up (CHG-003).
// Lists every money cell that still contains paise, who would change, and what it does to
// customer balances and invoice statuses — WITHOUT modifying the database.
//
//   $env:DB_PATH="$env:APPDATA\ags-erp\erp.db"; npm run report:whole-rupee
//   (any path works; the file is opened read-only)
//
// Runs inside Electron (better-sqlite3 is built for Electron's ABI): `electron scripts/whole-rupee-report.cjs`
const { app } = require('electron');
const path = require('path');
const Database = require('better-sqlite3');
const { toMilli, roundToWhole, statusAfterTotalChange } = require(path.join(__dirname, '..', 'shared', 'invoiceTotals.js'));

const dbPath = process.env.DB_PATH || path.join(process.env.APPDATA || '', 'ags-erp', 'erp.db');
const db = new Database(dbPath, { readonly: true, fileMustExist: true });

const frac = (v) => v !== null && v !== undefined && toMilli(v) % 1000 !== 0;
const money = (n) => (Math.round(n * 1000) / 1000).toString();
const out = [];
const say = (...a) => out.push(a.join(' '));

say(`Database : ${dbPath}`);
say(`Schema   : v${db.prepare('SELECT version FROM schema_version WHERE id = 1').get().version}`);
say('');

// ── 1. Fractional money cells ─────────────────────────────────────────────
const targets = [
  ['customer_maal_account', 'id', ['maal_amount'], 'WILL ROUND'],
  ['customer_jama_account', 'id', ['jama_amount'], 'WILL ROUND'],
  ['invoices', 'invoice_id', ['grand_total'], 'WILL ROUND'],
  ['quick_sales', 'qs_id', ['total'], 'WILL ROUND'],
  // CHG-028: rates and the charges of old documents are frozen (kept exactly as saved)
  ['products', 'code', ['cost_price', 'selling_price'], 'KEPT (rates may have decimals)'],
  ['invoices', 'invoice_id', ['packing', 'freight', 'riksha'], 'KEPT (old documents)'],
  ['customer_order_items', 'id', ['selling_price'], 'KEPT (rates may have decimals)'],
  ['supplier_order_items', 'id', ['cost_price'], 'KEPT (rates may have decimals)'],
  ['quick_sale_items', 'id', ['selling_price'], 'KEPT (old documents)'],
  ['invoice_items', 'id', ['selling_price'], 'KEPT (old documents)'],
  ['supplier_maal_account', 'id', ['maal_amount'], 'NOT TOUCHED (supplier ledger)'],
  ['supplier_jama_account', 'id', ['jama_amount'], 'NOT TOUCHED (supplier ledger)'],
];
say('1. FRACTIONAL MONEY CELLS');
say('table'.padEnd(26), 'column'.padEnd(14), 'rows'.padStart(5), '  action');
let willRound = 0;
const details = [];
for (const [table, key, cols, action] of targets) {
  for (const col of cols) {
    const rows = db.prepare(`SELECT ${key} AS k, ${col} AS v FROM ${table} WHERE ${col} IS NOT NULL`).all().filter((r) => frac(r.v));
    say(table.padEnd(26), col.padEnd(14), String(rows.length).padStart(5), ' ', action);
    if (action === 'WILL ROUND') willRound += rows.length;
    rows.slice(0, 12).forEach((r) => details.push(`   ${table}.${col} [${r.k}]  ${r.v}  ->  ${roundToWhole(r.v)}`));
  }
}
say('');
say(details.length ? 'Examples (max 12 per column):' : 'No fractional money found.');
details.forEach((d) => say(d));
say('');
say(`Total cells that would be rounded: ${willRound}`);
say('');

// ── 2. Effect on customer balances (ledger = invoices + maal-only rows − jama) ─
say('2. CUSTOMER BALANCE EFFECT  (balance = invoices + manual maal − payments)');
const customers = db.prepare('SELECT customer_id, name FROM customers ORDER BY customer_id').all();
const invByCust = db.prepare('SELECT grand_total FROM invoices WHERE customer_id = ?');
const maalOnly = db.prepare(`SELECT maal_amount FROM customer_maal_account m WHERE customer_id = ?
                              AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.invoice_id = m.maal_invoice_no)`);
const jamaByCust = db.prepare('SELECT jama_amount FROM customer_jama_account WHERE customer_id = ?');
const sum = (rows, f) => rows.reduce((s, r) => s + f(Object.values(r)[0]), 0);
let anyDelta = false;
for (const c of customers) {
  const inv = invByCust.all(c.customer_id), mo = maalOnly.all(c.customer_id), ja = jamaByCust.all(c.customer_id);
  const before = sum(inv, Number) + sum(mo, Number) - sum(ja, Number);
  const after = sum(inv, roundToWhole) + sum(mo, roundToWhole) - sum(ja, roundToWhole);
  const delta = after - before;
  if (Math.abs(delta) > 0.0005) {
    anyDelta = true;
    say(`  ${c.customer_id.padEnd(10)} ${String(c.name).slice(0, 28).padEnd(28)} before ${money(before).padStart(12)}  after ${money(after).padStart(10)}  change ${delta > 0 ? '+' : ''}${money(delta)}`);
  }
}
if (!anyDelta) say('  No customer balance changes.');
say('');

// ── 3. Invoices whose status would change ──────────────────────────────────
say('3. INVOICE STATUS EFFECT (total and its payments both rounded, status re-evaluated)');
const invoices = db.prepare('SELECT invoice_id, grand_total, status FROM invoices').all();
const paid = db.prepare('SELECT COALESCE(SUM(jama_amount),0) p FROM customer_jama_account WHERE linked_invoice_id = ?');
const pays = db.prepare('SELECT jama_amount FROM customer_jama_account WHERE linked_invoice_id = ?');
let statusChanges = 0, touched = 0;
for (const i of invoices) {
  const p = pays.all(i.invoice_id).map((r) => r.jama_amount);
  const newTotal = roundToWhole(i.grand_total);
  const newPaid = p.reduce((s, v) => s + roundToWhole(v), 0);
  const changed = frac(i.grand_total) || p.some(frac);
  if (!changed) continue;
  touched++;
  const next = statusAfterTotalChange({ grandTotal: newTotal, totalPaid: newPaid, currentStatus: i.status });
  const flag = next !== i.status ? '  <-- status changes' : '';
  if (flag) statusChanges++;
  say(`  ${i.invoice_id.padEnd(8)} total ${money(i.grand_total).padStart(10)} -> ${String(newTotal).padStart(7)}   paid ${money(paid.get(i.invoice_id).p).padStart(10)} -> ${String(newPaid).padStart(7)}   ${i.status} -> ${next}${flag}`);
}
if (!touched) say('  No invoice would change.');
say(`  Invoices touched: ${touched}   of which status changes: ${statusChanges}`);
say('');

// ── 4. Supplier orders: advance payments live in the supplier ledger (untouched) ─
const supAdv = db.prepare("SELECT COUNT(*) c FROM supplier_jama_account WHERE jama_remark LIKE 'Order %'").get().c;
const supAdvFrac = db.prepare("SELECT jama_amount v FROM supplier_jama_account WHERE jama_remark LIKE 'Order %'").all().filter((r) => frac(r.v)).length;
say(`4. Supplier order advance payments: ${supAdv} (with paise: ${supAdvFrac}) — supplier ledger is NOT migrated; the order screen will show them rounded.`);

console.log(out.join('\n'));
db.close();
app.exit(0);
