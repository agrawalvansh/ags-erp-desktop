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
- `version = N` → all migrations up to vN have been applied (**the current code ends at v7**; v1–v6 were removed in 2.8.0, see *Migration history*)
- a file whose version is 1–5 (or 0 with data in it) is **refused** at start-up — it must be opened with 2.7.1 first

### 2. `MIGRATIONS` Array

A JavaScript array at the top of `db.js`. Each entry is an object:

```js
{
  version: 8,                    // Must be sequential: the next one after the last (currently v7)
  description: 'What this does', // Human-readable, logged to console
  up: (db) => {                  // The migration function
    // Use safeAddColumn() for ALTER TABLE operations
    // Use db.prepare().run() for anything else
  }
}
```

**Rules:**
- Versions must be **sequential integers** that are never reused (the list now starts at 7: v1–v6 ran everywhere and were deleted)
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
    version: 8,  // ← next sequential number (v7 is the last one in db.js)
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

**Step 3:** Put the **same column into the `CREATE TABLE`** of that table too (a brand-new database no longer replays old migrations, so its table must already have the final layout; `safeAddColumn` then simply skips). If you're adding a **new table**, add its `CREATE TABLE IF NOT EXISTS` statement in the table creation section (before migrations) AND add the table to `EXPECTED_SCHEMA`.

**Step 4:** Test:
- Fresh install (delete `erp.db`) → should create everything
- Upgrade (keep old `erp.db`) → should add missing columns
- Re-run (same version) → should do nothing (idempotent)

That's it. Three places: `MIGRATIONS`, `EXPECTED_SCHEMA`, and the `CREATE TABLE`. Add a check to `tests/integration/chg035-v7-startup.cjs` (a copy of the previous version with the column dropped must upgrade, a fresh file must have it).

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

## Migration history — v1 to v6 were removed from the code in 2.8.0

Until 2.6.x the migrations only added columns. **2.7.0 also migrated DATA** (invoice totals, payments, statuses). Every real database has been through them: the shop's live file was upgraded by 2.7.x and stores **`schema_version` = 6**. In **2.8.0 the code of v1–v6 was deleted** (they had run everywhere; the data logic in `shared/` and its tests went with them). The numbering simply **continues at v7** — it is not restarted, because every existing file already says "version 6".

| Version | What it did | Shipped in |
|---|---|---|
| v1 | `customer_order_items.selling_price`, `supplier_order_items.cost_price` (these two columns are now part of the `CREATE TABLE`s) | 2.6.x |
| v2 / v3 | recompute every invoice total (3-decimal lines, ONE half-up rounding) and copy it to the invoice's own ledger row | 2.7.0 |
| v4 | whole rupees for amounts owed / paid (invoice totals, ledger, payments, quick-sale totals) | 2.7.0 |
| v5 | align data of older versions (invoice status raised to what the linked payments say, notification amounts, document counters, empty legacy tables) | 2.7.0 |
| v6 | settle the owner-approved accounts (status only) | 2.7.0 |
| **v7** | `quick_sales.customer_name`, `customer_mobile`, `customer_address` (optional customer details of a Quick Sale) **and** a rebuild of `invoice_items` (4 new columns `product_name`, `product_size`, `packing_type`, `is_temporary` for AD-HOC lines; the foreign key to `products` is dropped — `shared/invoiceItemsAdhoc.js`) | **2.8.0** (v7 was extended before its release; it is frozen once 2.8.0 ships) |

**How the `invoice_items` rebuild works (the one data migration left in the code).** SQLite cannot drop a foreign key in place, so: new table → copy every row with its `id` (the same column types, `quantity INTEGER` included, so a fractional quantity stays a REAL) → drop → rename → recreate `idx_invoice_items`. It skips itself when `is_temporary` already exists (fresh files, a second run). A fingerprint of `id, invoice_id, product_code, quantity, selling_price` **and their storage types** is taken before and after; a difference, a new orphan invoice reference, or an existing line that came out flagged ad-hoc **throws** (the transaction rolls back, the file stays as it was). With rows present a permanent `erp.db.backup-v7-<time>` is left next to the file. A database that already says "v7" but still has the old table (a developer machine) is healed by the existing safety net (stored version ≥ newest migration + a missing column → version reset → v7 runs again). Rehearsed on a copy of the real data (6,591 lines): identical, integrity ok, ~25 ms, `report:prod-readiness` 0 FAIL.

**Where the old code is:** git history — the last commit that still contains v1–v6 and their tests is commit `8c2ce38` ("v2.7.1 follow-up", the 2.7.1 release; `git tag v2.7.1 8c2ce38` makes it easy to find) (`git log --oneline -- shared/prodAlignment.js`; `git show <commit>:db.js`). `docs/changes.md` (local) and `docs/RELEASE_NOTES_2.7.0.md` describe the rules and the verification of that upgrade.

**A data file older than v6 is refused.** `db.js` checks the stored version **before it creates or changes anything** (`olderThanSupported`): version 1–5, or version 0 that already holds data, stops the app with *"This data file is from an older version … Open it once with version 2.7.1 first, then use this version. Nothing in the file was changed."* — the file stays byte-for-byte as it was. A brand-new empty file (version 0, no data) is a normal first start. **To upgrade an old file:** install 2.7.1, start it once on that file (v2–v6 run, with their `erp.db.backup-vN-<time>` copies), then install this version.

**Also happening at every start (not migrations — existing behaviour of the app):** quick sales older than 30 days are deleted (daily job) · products without a Marathi name get one through the internet (only the two Marathi columns change; offline it does nothing) · reminder / overdue scans run but do nothing while no customer has reminders on · the two ledger-guard triggers of `shared/ledgerGuards.js` are **dropped and re-created at every start** (edit the definition there and every database picks it up) · `app_state.last_app_version` is set.

**Verifying an upgrade yourself (about 10 minutes; always on COPIES)**
1. Close the app. Copy `erp.db` to `before.db` (keep it) and to `check.db`.
2. `$env:DB_PATH="C:\path\check.db"; npm run report:prod-readiness` — a few ATTENTION lines are normal, 0 FAIL. (The report is read-only and works on any database.)
3. Start the new version once. **If an error dialog appears: stop, copy its text, restore `before.db` over `erp.db`.** The terminal of `npm run dev` prints `[DB] Running 1 pending migration(s) from v6...` and `[DB] ✓ Migration v7`.
4. Close the app, copy `erp.db` to `after.db`, then `$env:DB_PATH="C:\path\after.db"; $env:COMPARE_DB="C:\path\before.db"; npm run report:prod-readiness` → **must print 0 FAIL**. (Expected exception when the real app was started: its daily job deletes quick sales older than 30 days, so the report may show two FAIL lines about `quick_sales` / `quick_sale_items` — fine only if every removed sale is older than 30 days.)
5. **Rollback:** close the app and copy `before.db` back over `erp.db`.

**Tests that guard this:** `tests/integration/chg035-v7-startup.cjs` (`npm run test:integration:startup` — starts the real `db.js` in separate Electron processes: new file, second start, a v6 copy runs only v7 with no backup copy and no data lost, a file older than v6 is refused and left byte-identical, a v7 file missing a column heals), `tests/integration/chg011-quick-sales.cjs` (the new fields through the handlers), `tests/unit/quickSaleCustomer.test.js` (source guard: `MIGRATIONS` has only v7, the removed helpers are gone). Each rule was broken on purpose once to prove a test fails.

---

## Troubleshooting

### "The app won't open on my other laptop after update"

1. Check the error dialog — it will list exactly which columns/tables are missing
2. Make sure the `MIGRATIONS` array in `db.js` includes all needed ALTER TABLE changes
3. Rebuild and re-install

### "This data file is from an older version of the app"

The file is from before 2.7.0 (schema older than v6) and this version no longer contains the old migrations. Nothing was changed. Install **2.7.1**, start it once on that file, then use this version (see *Migration history* above).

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
| `shared/*.js` | Business rules shared by the app and the tools (`invoiceTotals`, `customerDetails`, `settleInvoices`) and the DB guard triggers (`ledgerGuards`) |
| `scripts/prod-readiness-report.cjs`, `scripts/settle-invoices.cjs` | Read-only report to judge a database / an upgrade; one-off settle script (dry run by default) |
| `main.cjs` | Checks `db.dbError` on startup, shows error dialog if non-null |
| `docs/migrations.md` | This file — reference guide |

---

## Rules Summary

1. **Never edit an existing migration** — only add new ones at the end
2. **Always update `EXPECTED_SCHEMA`** when adding columns or tables
3. **Always use `safeAddColumn()`** for ALTER TABLE — never raw ALTER
4. **Versions must be sequential** and never reused — v1–v6 are gone from the code but their numbers are taken; the next new migration is **v8** (no gaps, no decimals)
5. **Each migration must be idempotent** — safe to run multiple times
6. **Test both fresh install AND upgrade** before shipping a new version
7. **A migration that changes DATA** must: take a permanent backup copy first (`fs.copyFileSync(db.name, …)` — the old `backupBeforeMigration` helper was removed in 2.8.0, see git history), live in `shared/` with its own tests (synthetic + `FIXTURE_DB` on a real copy), carry a **post-check that throws** (the transaction then rolls back), never find a ledger row by number alone, never touch rates / line items / supplier tables unless that is its stated purpose, and be rehearsed with `npm run report:prod-readiness` (`COMPARE_DB`) → 0 FAIL
8. **Triggers** are defined only in `shared/ledgerGuards.js` and re-created at every start — never with a create-only-if-missing statement
