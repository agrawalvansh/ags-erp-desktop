# SQLite correctness (better-sqlite3)

Contents: connection settings · transactions · constraints · triggers · backup · what is measured here

Sources: SQLite docs (WAL, STRICT tables, foreign keys, pragma pages), better-sqlite3 API and performance docs, `docs/compilation.md`. Pragma page partly summarised by the fetch tool. "(judgement)" marks project choices.

## Connection settings
- `PRAGMA foreign_keys = ON` per connection (already set in `db.js`). It is a silent no-op inside a transaction. better-sqlite3's own build compiles with foreign keys on by default; still read it back in a startup check (judgement).
- `journal_mode`: today the default (DELETE). WAL is generally recommended by better-sqlite3 for performance, persists in the file, keeps `-wal`/`-shm` files next to the DB (never copy the `.db` alone while open) and needs shared memory on one host: the DB lives under `%APPDATA%\Roaming`, which can be a redirected profile on domain machines. Switching is reversible but changes the file's mode: decide it as its own change, after a backup and with a restore rehearsal (judgement; the shop's single connection gains little).
- `synchronous`: SQLite's default for rollback-journal mode is FULL; better-sqlite3 compiles WAL with `synchronous=NORMAL` (can lose the last commits on power loss, not corrupt). For a ledger set FULL explicitly if WAL is ever adopted.
- Run pragmas with `db.pragma()`; not through prepared statements. The bundled build uses `SQLITE_DQS=0`: a double-quoted string literal in SQL is an error, so write string literals with single quotes.
- Check the bundled SQLite at runtime: `SELECT sqlite_version()` (the docs on `master` named 3.54.1; the installed package may differ).

## Transactions (better-sqlite3)
- Wrap each business operation in `db.transaction(fn)`. `.immediate` takes the write lock up front, which only matters with a second connection (scripts, backup); the app has one, so today it is optional. Nested calls become savepoints.
- Do not issue raw COMMIT/ROLLBACK inside, do not mix manual and wrapped transactions, never `await` inside (the transaction commits at the first `await`; four handlers are async today and must fetch first, then write).
- After catching an error inside a transaction, check `db.inTransaction`: SQLite may already have rolled back.

## Constraints
- New tables: consider `STRICT` (SQLite 3.37+; types INT, INTEGER, REAL, TEXT, BLOB, ANY enforced) with `NOT NULL` and `CHECK` on amounts. Existing tables cannot gain STRICT or CHECK in place: they need the rebuild in `migrations-and-risk.md`, and old rows must be checked first (this app has fractional quantities stored in an INTEGER column and paise in old supplier ledger rows).
- Money as `INTEGER` whole rupees; better-sqlite3 returns it as a JS number: stay inside the safe-integer range.
- Foreign keys on ledger parents: `NO ACTION`/`RESTRICT`, avoid `CASCADE` on ledger lines (judgement). Index every child key column.
- `PRAGMA foreign_key_check` returns one row per violation (child table, rowid, parent table, constraint index); `integrity_check` does not detect foreign-key errors.

## Triggers
Last-line guards (for example refusing UPDATE/DELETE of linked ledger rows) live only in `shared/ledgerGuards.js` and are dropped and re-created at every start. A trigger added later guards only new writes: also check existing rows. Corrections are new reversing entries, not edits.

## Backup
Use `db.backup(dest)` rather than a file copy of a live DB; only one connection should write while it runs. **Today `db.js` does something weaker**: the pre-migration backup is `fs.copyFileSync` of the DB file at startup (acceptable before any write in rollback-journal mode), a failed copy only logs a warning and the migration still runs, and nothing checks that the copy opens. Rule: a failed pre-migration backup stops the migration, and the copy is opened and `integrity_check`ed. A scheduled, rotated, verified `db.backup()` into a folder the owner can see is a separate backend change (tracker E3).
