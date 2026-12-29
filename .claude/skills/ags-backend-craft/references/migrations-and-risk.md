# Migrations and risk

Contents: process · table rebuild · risks for the live data · decisions that need their own change

Sources: SQLite "ALTER TABLE" (12-step procedure, full text), pragma docs, STRICT tables page; project rules in `docs/migrations.md` (authoritative here).

## Process (project rules)
Append-only list in `db.js` (next is **v8**); never edit v1-v7 or `safeAddColumn` (hooks and `npm run harness:check` verify). Each migration: backup first, own transaction, idempotent, post-check that throws, tests, and a rehearsal on a **copy** of real data (`COMPARE_DB=docs/erp-PROD.db npm run report:prod-readiness`, read-only). A new column goes in three places: migration, `EXPECTED_SCHEMA`, `CREATE TABLE`.

## Rebuilding a table (SQLite's documented 12 steps, summarised)
1. `PRAGMA foreign_keys=OFF` (outside the transaction; it is a no-op inside one). 2. `BEGIN`. 3. Save the table's indexes, triggers and views from `sqlite_schema`. 4. `CREATE TABLE new_X` with the new layout. 5. `INSERT INTO new_X SELECT ... FROM X`. 6. `DROP TABLE X`. 7. `ALTER TABLE new_X RENAME TO X` (never rename the old table first: it can corrupt references). 8. Re-create indexes, triggers, views. 9. Re-create affected views. 10. `PRAGMA foreign_key_check`. 11. `COMMIT`. 12. `PRAGMA foreign_keys=ON`. v7's `invoice_items` rebuild (`shared/invoiceItemsAdhoc.js`) is the in-repo example.

## Risks, by decision
| Decision | Risk with real data | Safeguard |
|---|---|---|
| Add STRICT / CHECK to an old table | rows that violate it (text in numeric columns, ~1,700 fractional quantities in an INTEGER column, paise in old supplier rows) break the copy | detection query first; keep column affinity on rebuild; rehearse on the copy |
| Whole-rupee rule on old supplier rows | rows with paise cannot be forced to whole rupees without changing totals | do not rewrite old rows; refuse new decimals only (owner decision needed for any data change) |
| Turn on / verify foreign keys more strictly | existing violations start failing writes | `foreign_key_check` on the copy first; fix data in a separate migration |
| Switch to WAL | persistent mode change, extra files, older tools cannot read | its own change, backup, restore rehearsal, installer test |
| Add a trigger later | guards only new writes | also query existing rows |
| `ADD COLUMN ... REFERENCES` with foreign keys on | rejected unless the default is NULL | use a NULL default |
| Change the success-or-error result shape | breaks every caller | update all callers in the same release, or do not change it |

## Anything that touches stored data
Data migrations follow rules 7-8 of `docs/migrations.md`: own transaction, permanent backup, post-check that throws, tests. The owner decides data changes; a design that implies one says so in the open questions.
