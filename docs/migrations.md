# AGS ERP — Database Migration & Schema Validation Guide

> **File:** `db.js`  
> **Last Updated:** November 2026 (release 2.7.0)  
> **Who is this for?** Any developer (or AI assistant) maintaining or upgrading this app.

---

## Why This Exists

AGS ERP is installed via NSIS (Windows `.exe`). When you install a **new version over an old one**, the app code is replaced but the **SQLite database in `%APPDATA%`** is preserved. This means:

- New columns added in code won't exist in the old database
- New tables won't be created (because `CREATE TABLE IF NOT EXISTS` only checks if the *table* exists, not if it has all the right columns)
- The app will crash deep inside an IPC handler with an unhelpful error

The migration system solves this by:

1. **Tracking the DB schema version** in a `schema_version` table
2. **Running pending migrations** in order on every app startup
3. **Validating the final schema** against what the code expects
4. **Showing a clear error dialog** if anything is wrong

---

## Architecture

```mermaid
flowchart TD
    A["App starts"] --> B["Open erp.db (better-sqlite3)"]
    B --> C["Create core tables (CREATE TABLE IF NOT EXISTS)"]
    C --> D["Create schema_version table if missing"]
    D --> E["Read current DB version"]
    E --> F{"Run pending migrations\nin order"}
    F -->|Success| G["Validate all tables + columns\nagainst EXPECTED_SCHEMA"]
    F -->|Failure| H["Show Electron dialog\nwith migration error details"]
    G -->|Pass| I["Export db — app continues"]
    G -->|Fail| J["Show Electron dialog\nlisting missing tables/columns"]
    H --> K["app.quit()"]
    J --> K
```

---

## Key Components in `db.js`

### 1. `schema_version` Table

```sql
CREATE TABLE IF NOT EXISTS schema_version (
  id      INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL DEFAULT 0
)
```

Single-row table. The `CHECK (id = 1)` constraint ensures only one row ever exists. The `version` column tracks which migrations have already been applied.

- `version = 0` → fresh DB, no migrations run yet
- `version = 1` → baseline migrations applied
- `version = N` → all migrations up to vN have been applied

### 2. `MIGRATIONS` Array

A JavaScript array at the top of `db.js`. Each entry is an object:

```js
{
  version: 1,                    // Must be sequential (1, 2, 3, ...)
  description: 'What this does', // Human-readable, logged to console
  up: (db) => {                  // The migration function
    // Use safeAddColumn() for ALTER TABLE operations
    // Use db.prepare().run() for anything else
  }
}
```

**Rules:**
- Versions must be **sequential integers** starting from 1
- Each migration must be **idempotent** — running it twice must not break anything
- Use `safeAddColumn()` for adding columns (it silently skips if column already exists)
- Never remove or edit an existing migration — only add new ones at the end

### 3. `safeAddColumn()` Helper

```js
function safeAddColumn(db, table, column, definition) {
  try {
    db.prepare(`SELECT ${column} FROM ${table} LIMIT 1`).get()
  } catch {
    db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`).run()
  }
}
```

This is the core utility for safe column additions. It:
- Tries to SELECT the column — if it exists, does nothing
- If the SELECT throws (column doesn't exist), runs ALTER TABLE to add it
- This is idempotent — safe to run multiple times

### 4. `EXPECTED_SCHEMA` Map

A plain JavaScript object mapping every table name to its expected column list:

```js
const EXPECTED_SCHEMA = {
  products: ['code', 'name', 'size', 'cost_price', 'selling_price', ...],
  customers: ['customer_id', 'name', 'address', 'mobile', ...],
  // ... every table in the app
}
```

This is the **source of truth** for what the DB must look like. After all migrations run, every table and column in this map is checked against the actual DB.

### 5. `validateSchema()` Function

```js
function validateSchema(db, expectedSchema) {
  const errors = []
  for (const [table, expectedCols] of Object.entries(expectedSchema)) {
    const actualCols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name)
    if (actualCols.length === 0) {
      errors.push(`Table "${table}" does not exist`)
      continue
    }
    for (const col of expectedCols) {
      if (!actualCols.includes(col)) {
        errors.push(`Column "${table}.${col}" is missing`)
      }
    }
  }
  return errors  // empty array = all good
}
```

### 6. Error Export

```js
module.exports = db
module.exports.dbError = dbError  // null if OK, string if error
```

`main.cjs` checks `db.dbError` after require. If it's non-null, a native OS dialog is shown and the app quits.

---

## How to Add a New Migration

### Step-by-step

**Step 1:** Add a new entry to the `MIGRATIONS` array in `db.js`:

```js
const MIGRATIONS = [
  // ... existing migrations ...

  {
    version: 2,  // ← next sequential number
    description: 'Add discount column to invoices',
    up: (db) => {
      safeAddColumn(db, 'invoices', 'discount', 'REAL DEFAULT 0.0')
    }
  },
]
```

**Step 2:** Update the `EXPECTED_SCHEMA` to include the new column:

```js
const EXPECTED_SCHEMA = {
  // ...
  invoices: ['invoice_id', ..., 'payment_due_days', 'discount'],  // ← added here
  // ...
}
```

**Step 3:** If you're adding a **new table**, also add the `CREATE TABLE IF NOT EXISTS` statement in the table creation section (before migrations) AND add the table to `EXPECTED_SCHEMA`.

**Step 4:** Test:
- Fresh install (delete `erp.db`) → should create everything
- Upgrade (keep old `erp.db`) → should add missing columns
- Re-run (same version) → should do nothing (idempotent)

That's it. Two changes: one in `MIGRATIONS`, one in `EXPECTED_SCHEMA`.

---

## Migration Types — Examples

### Adding a column

```js
{
  version: 3,
  description: 'Add GST number to customers',
  up: (db) => {
    safeAddColumn(db, 'customers', 'gst_number', 'TEXT DEFAULT NULL')
  }
}
```

### Adding multiple columns

```js
{
  version: 4,
  description: 'Add shipping fields to invoices',
  up: (db) => {
    safeAddColumn(db, 'invoices', 'shipping_address', 'TEXT DEFAULT NULL')
    safeAddColumn(db, 'invoices', 'shipping_date', 'TEXT DEFAULT NULL')
    safeAddColumn(db, 'invoices', 'tracking_number', 'TEXT DEFAULT NULL')
  }
}
```

### Adding a new table

```js
{
  version: 5,
  description: 'Add purchase returns table',
  up: (db) => {
    db.prepare(`
      CREATE TABLE IF NOT EXISTS purchase_returns (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        supplier_id TEXT NOT NULL,
        return_date TEXT NOT NULL,
        amount      REAL NOT NULL,
        reason      TEXT,
        FOREIGN KEY(supplier_id) REFERENCES suppliers(supplier_id)
      )
    `).run()
  }
}
```

> Remember to also add the `CREATE TABLE IF NOT EXISTS` in the main table creation section and add it to `EXPECTED_SCHEMA`.

### Adding an index

```js
{
  version: 6,
  description: 'Add index on invoice_date for report queries',
  up: (db) => {
    db.prepare('CREATE INDEX IF NOT EXISTS idx_invoices_date_status ON invoices(invoice_date, status)').run()
  }
}
```

> Indexes don't need to be in `EXPECTED_SCHEMA` — only tables and columns are validated.

### Data migration (backfill)

```js
{
  version: 7,
  description: 'Backfill default GST rate for existing products',
  up: (db) => {
    safeAddColumn(db, 'products', 'gst_rate', 'REAL DEFAULT 18.0')
    db.prepare('UPDATE products SET gst_rate = 18.0 WHERE gst_rate IS NULL').run()
  }
}
```

---

## What the Error Dialog Looks Like

When the schema validation fails, the user sees a native Windows dialog:

```
┌─ AGS ERP — Database Error ─────────────────────────────┐
│                                                         │
│  Database schema validation failed:                     │
│                                                         │
│  Column "invoices.discount" is missing                  │
│  Column "customers.gst_number" is missing               │
│                                                         │
│  Current DB version: 1                                  │
│  Expected DB version: 3                                 │
│                                                         │
│  Please contact Vansh for an updated version.           │
│                                                         │
│                    [ OK ]                                │
└─────────────────────────────────────────────────────────┘
```

This gives you **exactly** what's wrong so you can fix it in the next build.

---

## Data migrations shipped in 2.7.0 (v2 → v6) — and how to verify them

Until 2.6.x the migrations only added columns. **2.7.0 also migrates DATA** (invoice totals, payments, statuses). They run **automatically, once, at the first start of the new version**, in order, each in **its own transaction**. Before every version the app copies the database next to itself as `erp.db.backup-vN-<UTC time>` (`…-v2-` is the untouched original, `…-v3-` the state after v2, and so on). If a version throws, that version is rolled back, the app shows an error dialog with the backup path, and the next start resumes from it. The data logic lives in `shared/` (plain CommonJS, unit- and integration-tested), `db.js` only calls it.

| Version | Purpose | Code | Changes | Never touches |
|---|---|---|---|---|
| v1 | optional columns on order items | `db.js` | nothing on a database that already has them | — |
| v2 | recompute every invoice **total** with the agreed rule and copy it to the invoice's own ledger row | `shared/invoiceTotals.js` (`recomputeAllInvoices`) | `invoices.grand_total`, the invoice's own `customer_maal_account.maal_amount`, `invoices.status` (only when the total changed) | invoice lines, rates, charges, payments, other customers' ledger rows |
| v3 | the same rule once more (databases that once ran an earlier v2) | same | nothing on a database that ran the final v2 | — |
| v4 | whole rupees for **amounts owed / paid** | `shared/wholeRupeeMigration.js` | `invoices.grand_total`, `customer_maal_account.maal_amount`, `customer_jama_account.jama_amount`, `quick_sales.total`; then ledger = invoice total, status and notification amounts of the touched invoices | **rates, line items, packing / freight / riksha, products, supplier tables** |
| v5 | bring data of older versions in line | `shared/prodAlignment.js` | invoice **status raised** to what the linked payments say, notification amounts, document counters (raised only), the four **empty** legacy `reusable_*_numbers` tables dropped | money, anything else |
| v6 | settle the owner-approved accounts | `shared/settleApproved.js` → `shared/settleInvoices.js` | `invoices.status` → `paid` for the unpaid invoices of approved accounts whose balance is ₹0 / in credit | everything except that status |

**The rules, exactly**
* **Invoice total (v2).** Σ (quantity × rate, kept to 3 decimals) + packing + freight + riksha, **rounded once** (half-up) to a whole rupee. An invoice already paid in full keeps its stored amount (only floating-point noise is cleaned). The ledger row is found by **invoice number AND customer** — a manual entry of another customer that merely has the same number is never touched.
* **Whole rupees (v4).** Half-up rounding of the four columns above; **at most ₹0.50 per value**. Payments are rounded together with their invoices — otherwise an invoice rounded to ₹39,646 whose payment stays ₹39,645.75 would show 25 paise pending for ever. A post-check aborts and rolls back if any paise is left in these columns.
* **Status (v5).** total = 0 → paid · linked payments ≥ total → paid · linked payments > 0 → partially paid · else awaiting. Only **linked** payments count. It **only raises** a status (a stored `paid` or `overdue` stays; `overdue` is never created by a migration). Document counters (`document_sequences`) are raised to the highest existing number, never lowered. A legacy table is dropped only if it is empty. `migration_history` is kept (rollback to 2.6.x).
* **Settle (v6).** Accounts are stored as one-way fingerprints of *customer id + name* (`sha256`, name trimmed / spaces collapsed / lower case) — **no names in the source**; a database in which that id carries another name is left alone. An approved account that owes money when the migration runs is skipped and logged. The migration compares ledger, payments, invoices (except status), invoice lines and customers before and after and **rolls back** on any difference. "Paid" is a stored label, not a lock: changing a payment of such an invoice, or editing it, makes the app recalculate the status from the **linked** payments.

**Proven on a real shop copy (397 invoices, schema v1 → v6):** 237 invoice totals and 49 payments changed, **none by more than ₹0.50**; 121 invoices changed status, **0 downgrades**; no row of any data table added or lost; customers, suppliers, products, invoice lines, quick sales and their lines, supplier ledger, orders, users and counters **identical**; the ledger equals the invoice total for every invoice; only an invoice's own ledger row changed. Re-running a version changes nothing.

**Also happening at the first start (not migrations — existing behaviour of the app):** quick sales older than 30 days are deleted (daily job) · products without a Marathi name get one through the internet (only the two Marathi columns change; offline it does nothing) · reminder / overdue scans run but do nothing while no customer has reminders on · the two ledger-guard triggers of `shared/ledgerGuards.js` are **dropped and re-created at every start** (edit the definition there and every database picks it up) · `app_state.last_app_version` is set.

**Verifying an upgrade yourself (about 15 minutes; always on COPIES)**
1. Close the app. Copy `erp.db` to `before.db` (keep it) and to `check.db`.
2. `$env:DB_PATH="C:\path\check.db"; npm run report:prod-readiness` — a few ATTENTION lines are normal, 0 FAIL.
3. Start the new version once. **If an error dialog appears: stop, copy its text, restore `before.db` over `erp.db`.** The terminal of `npm run dev` prints `[DB] v2:` … `[DB] v6:` lines (counts differ with your data).
4. Close the app, copy `erp.db` to `after.db`, then `$env:DB_PATH="C:\path\after.db"; $env:COMPARE_DB="C:\path\before.db"; npm run report:prod-readiness` → **must print 0 FAIL**. It checks: no row added or lost · frozen data identical · only invoices' own ledger rows changed by ≤ ₹0.50 · invoice totals changed ≤ ₹0.50 · payments rounded, nothing re-linked · no invoice shown as less paid than its linked payments · notification amounts · counters · ledger = invoice total. Add `$env:EXPECT_MIGRATED="1"` to treat "not yet migrated" states as FAIL.
   **Expected exception when the real app was started:** its daily job deletes quick sales older than 30 days (existing behaviour, not a migration), so on a database with old quick sales the report shows **two FAIL lines about `quick_sales` / `quick_sale_items`** (fewer rows than the source). That is fine **only if** every removed quick sale is older than 30 days and the remaining ones are unchanged — the packaged-app rehearsal of 2.7.0 removed 25 of 50 (newest removed: 32 days old) and changed none of the rest. Any other FAIL line is a stop.
5. Spot-check a handful of accounts and invoices against the report; accounts that became settled after the approved list are listed by the report ("candidates for the manual paid overwrite") — settle them with `npm run settle:invoices` (dry run by default, `APPLY=1` to write, `CONFIRM_LIVE=YES` for the app's own file).
6. **Rollback:** close the app and copy `before.db` (or `erp.db.backup-v2-<time>`, identical) back over `erp.db`.

**Tests that guard each version:** `tests/integration/a01-invoice-totals.cjs`, `chg003-whole-rupee.cjs` (v2–v4 incl. the cross-customer number clash), `chg029-prod-alignment.cjs` (v5), `chg033-settle-invoices.cjs` and `chg034-settle-migration.cjs` (v6) — each also runs on a copy of a real database when `FIXTURE_DB` is set — plus `tests/unit/invoiceTotals.test.js`, `invoiceStatus.test.js`, `settleApproved.test.js`, `ledgerIdentityGuard.test.js`. Each safety rule (scope by customer, never lower a status, drop only empty tables, status only, id **and** name must match) was broken on purpose once to prove a test fails.

---

## Troubleshooting

### "The app won't open on my other laptop after update"

1. Check the error dialog — it will list exactly which columns/tables are missing
2. Make sure the `MIGRATIONS` array in `db.js` includes all needed ALTER TABLE changes
3. Rebuild and re-install

### "Migration vN failed: ..."

1. The migration function threw an error
2. The transaction was rolled back — the DB is still at the previous version
3. Check the migration's `up()` function for bugs
4. Fix the migration code, rebuild, and re-install

### "I need to test on a fresh database"

1. Close the app
2. Delete `%APPDATA%\ags-erp\erp.db` (the exact path varies — check `app.getPath('userData')`)
3. Restart the app — a fresh DB will be created with all tables and migrations

### "I need to check the current DB version"

Open the app's developer tools (Ctrl+Shift+I) and run:

```js
await window.api.invoke('admin:getSchemaVersion')
```

Or check the DB file directly with any SQLite viewer:

```sql
SELECT version FROM schema_version WHERE id = 1
```

---

## File Reference

| File | Role |
|---|---|
| `db.js` | Schema creation, migration runner, validation, exports `db` + `dbError` |
| `shared/*.js` | The data logic of the migrations (`invoiceTotals`, `wholeRupeeMigration`, `prodAlignment`, `settleInvoices`, `settleApproved`) and the DB guard triggers (`ledgerGuards`) |
| `scripts/prod-readiness-report.cjs`, `scripts/settle-invoices.cjs` | Read-only report to judge a migration; one-off settle script (dry run by default) |
| `main.cjs` | Checks `db.dbError` on startup, shows error dialog if non-null |
| `docs/migrations.md` | This file — reference guide |

---

## Rules Summary

1. **Never edit an existing migration** — only add new ones at the end
2. **Always update `EXPECTED_SCHEMA`** when adding columns or tables
3. **Always use `safeAddColumn()`** for ALTER TABLE — never raw ALTER
4. **Versions must be sequential** — 1, 2, 3, ... (no gaps, no decimals)
5. **Each migration must be idempotent** — safe to run multiple times
6. **Test both fresh install AND upgrade** before shipping a new version
7. **A migration that changes DATA** must: take a backup first (`backupBeforeMigration`), live in `shared/` with its own tests (synthetic + `FIXTURE_DB` on a real copy), carry a **post-check that throws** (the transaction then rolls back), never find a ledger row by number alone, never touch rates / line items / supplier tables unless that is its stated purpose, and be rehearsed with `npm run report:prod-readiness` (`COMPARE_DB`) → 0 FAIL
8. **Triggers** are defined only in `shared/ledgerGuards.js` and re-created at every start — never with a create-only-if-missing statement
