---
name: ags-backend-craft
description: Rules for the AGS ERP backend - the IPC handler layer, validation in the main process, SQLite and better-sqlite3 correctness, whole-rupee money, ledger and linked-entry integrity, transactions, migrations and performance at shop scale, plus how to shrink the many near-identical handlers safely. Use in design, build and review for any change to ipcHandlers.js, preload.js, db.js, shared/, a schema, a migration or a ledger rule.
---

# Backend craft: small, validated, transactional

The backend is one Electron main process, `ipcHandlers.js` (about 80 channels in one closure, each wrapped by `wrap()` that returns `{ error }`), `preload.js` with an allow-list, and `db.js` with `better-sqlite3`. It holds real money data for a real shop. Correctness beats elegance; smaller code is welcome only when the tests pin the behaviour first (`ags-code-craft`, `ags-test-craft`).

## Rules that must survive (read first)
1. **The renderer is untrusted input.** Validate every argument in the main process: type, length, range, enum, whole rupees. The UI check is a courtesy, not the guard. Why: the main process owns the data; Electron's security guidance says to treat renderer data as untrusted.
2. **One narrow channel per operation, allow-listed.** Never expose raw `ipcRenderer` or a pass-through. A new channel goes in `ALLOWED_CHANNELS` and the handler together (`add-ipc-handler` skill). Prefer request/response (`invoke`/`handle`) over `send`.
3. **Handlers return `{ success }` or `{ error }`; callers check `.error`.** Thrown errors reach the renderer only as a message, so the shape must carry what the UI needs.
4. **A business operation is one synchronous transaction** (`db.transaction`). No `await`, no network, no file or PDF work inside it (a better-sqlite3 transaction function does not work with async functions; it commits at the first `await`, so fetch first and write after). After a caught error inside, check `db.inTransaction`. Why: half a write is a ledger that does not add up. (`.immediate` only matters with a second connection; there is one today.)
5.-7. **Money, ledger identity, linked entries and invoice status follow `ags-erp-knowledge/references/invariants.md`** (the one place that states them; owner decision D-3: whole rupees, a decimal is an error, never rounded silently). Here only what the checklist below tests: ledger rows are never edited to correct them, linked entries are guarded in the handler **and** by `shared/ledgerGuards.js`, status only through `computeInvoiceStatus` / `recalculateInvoiceStatus()`.
8. **Schema changes are appended migrations (next is v8), never edits of v1-v7**, each in its own transaction after a backup, with a post-check that throws. A new column goes in the migration, `EXPECTED_SCHEMA` and the `CREATE TABLE`. Read `docs/migrations.md` first.
9. **Prepared statements and SQL parameters only.** Never build SQL from renderer text, including table or column names.
10. **Shrink behind tests.** Collapsing handlers into a registry is a `refactor` change: characterization tests for the channels first, one family at a time (see `references/ipc-contract.md`).

## Checklist for the reviewer (pass or fail with evidence)
- [ ] Every new or changed channel: allow-listed, validates arguments, returns the `{success|error}` shape, has a test of the refusal path
- [ ] Multi-table writes in one transaction; nothing slow or asynchronous inside
- [ ] No money stored or accepted with decimals where the rule says whole rupees; no silent rounding
- [ ] Linked-entry guards intact in handler and trigger; identity by id + party, never by number alone
- [ ] Status only through the one function
- [ ] Schema: appended migration with backup (a failed backup stops the migration), post-check, tests, `EXPECTED_SCHEMA` and `CREATE TABLE` updated; v1-v7 untouched; real-data facts considered (`references/migrations-and-risk.md`)
- [ ] No raw SQL from user text; statements parameterised
- [ ] New query on a big table has its index (or a note why not)
- [ ] The change reuses an existing helper or registry entry instead of copying a handler

## References
- `references/ipc-contract.md` - read when adding or merging channels, or planning the handler registry.
- `references/sqlite-correctness.md` - read when touching db.js, PRAGMAs, transactions, backup or triggers.
- `references/ledger-and-money.md` - read when a change touches payments, ledgers, totals or status.
- `references/migrations-and-risk.md` - read before any schema or data change, constraint, WAL or foreign-key decision.
- `references/performance-at-shop-scale.md` - read when a screen or handler feels slow, or before adding an index.

Sources and how far each was verified: `docs/harness/research.md`. Items marked "(judgement)" are this project's own.
