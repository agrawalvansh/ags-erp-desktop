# Plan: `created_at` / `updated_at` on the main tables (migration v8)

**Status: planned and approved (decisions in section 9), not started. Target: release 2.9.0** (owner decision 2026-12-27; listed as T1 in `docs/To-Do.md`).
Written 2026-12-27. **2.8.0 is released and the owner approved starting it (2026-12-28): it is item E3-6 in `docs/TRACKER.md` (the backend phase, run through the harness), part of release 2.9.0.** It is a separate migration **v8**, never an edit of v7; the later migration for linked orders is v9.
Effort: **M** (about a day: migration + triggers + tests + real-data rehearsal).

## 1. Goal
Know **when a record was created and when it was last changed** on the main tables, for every new record from the day this ships.
Non-goals: no history / audit trail of old values, no change to any screen or PDF (showing the dates in the UI is an optional follow-up),
no guess of the dates of records that already exist.

## 2. Decisions (recommended defaults; the owner confirms the open ones in section 9)
| # | Decision | Recommendation | Why (checked in the code) |
|---|---|---|---|
| D1 | Which tables | `customers`, `suppliers`, `invoices`, `customer_orders`, `supplier_orders`, `quick_sales`, `customer_maal_account`, `customer_jama_account`, `supplier_maal_account`, `supplier_jama_account` get **both**; `products` gets only **`created_at`** | item tables are children of a header; `notifications` already has `created_at`; `document_sequences` / `app_state` / `users` / `schema_version` are system tables |
| D2 | Format | UTC text `YYYY-MM-DDTHH:MM:SS.sssZ` | the app already stores `products.updated_at` and `notifications.created_at` exactly like this (`new Date().toISOString()`); SQLite `strftime('%Y-%m-%dT%H:%M:%fZ','now')` gives the same shape. Show as local time when displayed |
| D3 | Old rows | **NULL** ("unknown") for both columns | there is no real timestamp: `invoice_time` is empty on old invoices; stamping them with the upgrade time would be false data. Keeps v8 a pure *add column* migration (no data rewritten) |
| D4 | Who fills the values | **database triggers**, not each handler | one place, covers every code path (`ipcHandlers.js` has many INSERT / UPDATE sites), same pattern as `shared/ledgerGuards.js` |
| D5 | What counts as an update | only **real edits**: `invoices.status` is excluded (it is recalculated from payments and by the daily overdue job, `recalculateInvoiceStatus`, `main.cjs` overdue scan) | otherwise "last updated" would change every night for no user action; also keeps the settle tool's rule "changes ONLY `invoices.status`" true |
| D6 | `products.updated_at` | **leave as it is** | it means "price / details last changed" and is shown on screen as "Updated: dd/mm/yyyy" (765 of 1,582 products have it). Do not repurpose or trigger-overwrite it |

## 3. The change, step by step
1. **`db.js` — migration v8** (appended after v7; v7 stays frozen): `safeAddColumn(db, '<table>', 'created_at', 'TEXT DEFAULT NULL')` and `updated_at` for each table in D1
   (`products`: `created_at` only). `ALTER TABLE ADD COLUMN` cannot take `CURRENT_TIMESTAMP` as a default — hence nullable text, filled by the triggers.
   Idempotent (safe to run twice). No row is rewritten, so it is **not** a data migration (rules 7–8 of `docs/migrations.md` do not apply); the usual
   `erp.db.pre-migration` safety copy still happens.
2. **Three places for the same columns** (rule from CLAUDE.md): the migration, the `CREATE TABLE` statements (fresh databases) and `EXPECTED_SCHEMA`.
3. **New file `shared/timestampTriggers.js`** with the same pattern as `shared/ledgerGuards.js`: every trigger is DROPped and re-CREATEd on every start, so
   an edit of the text reaches existing databases. Installed in `db.js` right after `installLedgerGuards(db)` (~L424). Update the header comment of
   `ledgerGuards.js` ("the ONLY place where the database triggers are defined") to point to both files.
   Two triggers per table (names `trg_<table>_created`, `trg_<table>_updated`):
   ```sql
   -- fill on insert (only if the code did not set it)
   CREATE TRIGGER trg_invoices_created AFTER INSERT ON invoices
   WHEN NEW.created_at IS NULL
   BEGIN UPDATE invoices SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
                             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE rowid = NEW.rowid; END;
   -- bump on a real edit (list the business columns; NOT status)
   CREATE TRIGGER trg_invoices_updated AFTER UPDATE OF customer_id, invoice_date, remark, packing, freight, riksha,
                                                        grand_total, invoice_time, is_private_note, payment_due_days ON invoices
   WHEN NEW.updated_at IS OLD.updated_at
   BEGIN UPDATE invoices SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE rowid = NEW.rowid; END;
   ```
   The `WHEN NEW.updated_at IS OLD.updated_at` guard lets code (or an import) set `updated_at` itself; SQLite runs triggers non-recursively by default
   (`recursive_triggers` is OFF — add a test that proves nothing loops). Generate the SQL from one table list so the 10 tables cannot drift.
   `products`: only the insert trigger for `created_at` (the `ON CONFLICT(code) DO UPDATE` upsert in `products:create` keeps `created_at`, which is right).
4. **`ipcHandlers.js`: no change expected.** Audit these before relying on the triggers (each is a "delete then insert" or a whole-row copy):
   - `invoices:update` — header must be an `UPDATE`, not delete + insert (else `created_at` restarts); an invoice's own Maal ledger row, order items.
   - the 8 `SELECT * FROM <table>` readers now also return the two fields to the screen (harmless); make sure no handler passes a whole row object into an
     INSERT / UPDATE with named parameters.
5. **`scripts/prod-readiness-report.cjs`**: the frozen-data comparison must list the OLD columns explicitly (as done for v7 `invoice_items`) and add a check
   "v8 columns exist, old rows are NULL, nothing else changed".

## 4. Tests (each rule broken on purpose once, per repo convention)
- **Integration (Electron, temp DB) `chgNNN-timestamps.cjs`:** for each table, create through the real handlers → both set, UTC format, equal; edit a business
  column → `updated_at` newer, `created_at` unchanged; **status-only** change of an invoice (payment added / overdue refresh) → `updated_at` **unchanged**;
  an explicit value is kept; product price update keeps `created_at` and still sets its own `updated_at`; upsert / revive keeps `created_at`;
  no trigger loop; second start is a no-op.
- **Startup / migration test (`chg035-v7-startup.cjs` pattern):** a v7 copy runs only v8, adds the columns, every old row is NULL, all old values identical
  (fingerprint), a fresh file already has the columns, a file with the columns but version 7 heals.
- **Existing suites must stay green:** settle (status only), ledger-identity, quick-sales, orders, release-fixes, a01.
- **Real-data rehearsal:** the v6 copy of `erp-PROD.db` (scratchpad `to_v6.cjs` / `prod_rehearsal.cjs` pattern) → v7 → v8; counts and old columns identical;
  `npm run report:prod-readiness` 0 FAIL.

## 5. Docs to update
`docs/migrations.md` (history: v8), `docs/features.md`, `docs/testing.md`, `.claude/CLAUDE.md` (invariant: timestamps are trigger-filled, status is excluded),
`docs/RELEASE_NOTES_<version>.md` (what changes; upgrade note: 2.7.1 cannot open a v8 file, restore the saved `erp.db` to go back), `docs/To-Do.md`.

## 6. Rollout and rollback
Same upgrade path as v7: install over the old version, first start runs v8 (instant: only `ADD COLUMN`). Back up `erp.db` first as always. Going back =
restore the saved `erp.db` (an upgraded file must not be opened by an older version). Nothing is lost if the triggers are later changed: they are recreated at start.

## 7. Risks
| Risk | Mitigation |
|---|---|
| `created_at` restarts where code deletes and re-inserts a row | audit in step 4, convert to `UPDATE` or copy the old value; covered by tests |
| `updated_at` noise from derived changes | status excluded (D5); the column list per table is reviewed |
| UTC shown as-is looks "wrong" by 5½ h | display through the existing date helpers (local time) when the UI shows it |
| Trigger text drifts from `EXPECTED_SCHEMA` | single table list drives migration, `CREATE TABLE`, schema map and triggers; a unit test compares them |
| Old rows have no dates | by design NULL; UI shows "—" (no fake dates) |

## 8. Out of scope (possible follow-ups)
Showing "Created / Updated" on the detail pages or in exports; an audit log of old values; per-line timestamps on item tables.

## 9. Owner decisions (2026-12-27) — all questions are settled
1. **Old records stay unknown (NULL)** — nothing is back-filled, so v8 is a pure *add column* migration (not a data migration).
2. **Table list in D1 confirmed** (ledgers included, item tables excluded; `products` gets only `created_at`).
3. **`invoices.status` changes never count as an update** (payments, overdue job) — the `updated_at` trigger lists the business columns only.
4. **No UI in this change** — the dates are only stored; showing them on screens / exports is a later follow-up (section 8).

The plan is ready to implement whenever the owner says so (after 2.8.0 is out, or as a separate v8 in the same release).
