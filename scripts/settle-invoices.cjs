// SETTLE INVOICES (CHG-033) — one-off: marks the still-unpaid invoices of the APPROVED accounts as PAID when the
// account's balance is ₹0 or in credit. Changes only invoices.status (see shared/settleInvoices.js). DRY RUN by default.
//
//   Dry run (opens the file read-only, prints what WOULD happen):
//     $env:DB_PATH="C:\path\to\copy-of-erp.db"; $env:ACCOUNTS_FILE="docs\prod-settle-approved-29nov.txt"; npm run settle:invoices
//   Apply (copies the file to <file>.before-settle-<time> first, then writes in ONE transaction):
//     ... plus  $env:APPLY="1"
//   ACCOUNTS="AGS-C-3,AGS-C-4" works instead of ACCOUNTS_FILE.
//   The app's own data file (%APPDATA%\ags-erp\erp.db) is only written with  $env:CONFIRM_LIVE="YES"  and the app CLOSED.
//
// Runs inside Electron because better-sqlite3 is built for Electron's ABI.
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const { settleInvoices, parseAccountIds } = require(path.join(__dirname, '..', 'shared', 'settleInvoices.js'));

const fail = (msg, code = 2) => { console.error(`\n✖ ${msg}`); app.exit(code); };
const money = (n) => (Math.round(Number(n) * 1000) / 1000).toLocaleString('en-IN', { maximumFractionDigits: 3 });

app.whenReady().then(() => {
  try {
    const dbPath = process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : '';
    if (!dbPath || !fs.existsSync(dbPath)) return fail('Set DB_PATH to the database file (a COPY while you are testing).');
    let accounts = parseAccountIds(process.env.ACCOUNTS || '');
    if (process.env.ACCOUNTS_FILE) accounts = parseAccountIds(fs.readFileSync(path.resolve(process.env.ACCOUNTS_FILE), 'utf8'));
    if (accounts.length === 0) return fail('Name the approved accounts: ACCOUNTS="AGS-C-3,AGS-C-4" or ACCOUNTS_FILE=<file with one account id per line>.');
    const apply = process.env.APPLY === '1';
    const liveFile = path.join(process.env.APPDATA || '', 'ags-erp', 'erp.db');
    if (apply && path.resolve(liveFile).toLowerCase() === dbPath.toLowerCase() && process.env.CONFIRM_LIVE !== 'YES') {
      return fail('This is the app\'s own data file. Close the app, then set CONFIRM_LIVE="YES" to write to it.');
    }

    let backupPath = '';
    if (apply) {
      backupPath = `${dbPath}.before-settle-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}`;
      fs.copyFileSync(dbPath, backupPath);
    }
    const db = new Database(dbPath, apply ? {} : { readonly: true, fileMustExist: true });
    const res = settleInvoices(db, { accounts, apply });

    const out = [`Database : ${dbPath}`, `Mode     : ${apply ? 'APPLY (written)' : 'DRY RUN (nothing is written)'}`, apply ? `Backup   : ${backupPath}` : '', ''].filter((l, i) => l !== '' || i === 3);
    let invoiceCount = 0; let skipped = 0;
    for (const a of res.plan) {
      if (a.outcome === 'skipped') { skipped++; out.push(`  SKIPPED  ${a.customer_id}  ${a.name || ''}  — ${a.reason}`); continue; }
      invoiceCount += a.invoices.length;
      out.push(`  ${a.customer_id.padEnd(9)} ${String(a.name).padEnd(28)} balance ${money(a.balance).padStart(10)}   ${a.invoices.length ? a.invoices.length + ' invoice(s) → paid' : 'nothing to do'}`);
      for (const i of a.invoices) out.push(`              ${i.invoice_id.padEnd(9)} ${i.invoice_date}  total ${money(i.grand_total).padStart(10)}  was ${i.status}`);
    }
    out.push('', `Accounts: ${res.plan.length} · skipped: ${skipped} · invoices ${apply ? 'set to paid' : 'that would be set to paid'}: ${apply ? res.invoicesSet : invoiceCount}${apply ? ` · notifications cleared: ${res.notificationsCleared}` : ''}`);
    if (!apply) out.push('Nothing was changed. Add APPLY="1" to write.');
    console.log(out.join('\n'));
    db.close();
    app.exit(0);
  } catch (e) { fail(e && e.message ? e.message : String(e)); }
});
