# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this project is

**AGS ERP Desktop** — an offline-first inventory, invoicing, and accounting desktop
application built for a real retail business (Amit General Store). It manages
products, GST-style invoices, customer/supplier accounts (double-entry ledgers),
purchase & sales orders, quick sales (POS), and notifications — all running
100% locally with a single SQLite file. There is no backend server and no
internet dependency for core functionality (only Marathi transliteration and
future OCR/voice model downloads touch the network).

Author: Vansh Agrawal. License: MIT.

## Tech stack

See `package.json` for the full dependency list and versions (Electron, React, Vite, Tailwind, better-sqlite3, etc.).

## Architecture

Security-first Electron setup: **context isolation is on, `nodeIntegration` is
off**. The renderer (React app) has zero direct access to Node.js APIs. All
communication goes through a whitelisted `contextBridge` API exposed as
`window.api`.

```
Renderer (React, Chromium)
  window.api.invoke('channel', payload)   ← only channels in the allowlist pass
        ↓ contextBridge (preload.js)
Main process (Node.js)
  ipcHandlers.js  → ~80 ipcMain.handle() channels, one per DB operation
  db.js           → schema creation, versioned migrations, schema validation, backup
        ↓ synchronous SQL
SQLite (erp.db in userData, better-sqlite3)
```

### Key files (root, not `src/`)

| File | Role |
|---|---|
| `main.cjs` | Electron main process: window lifecycle, menu, tray, IPC handler registration, backup/migration triggers |
| `preload.js` | Context bridge. Defines `ALLOWED_CHANNELS` (a `Set`) — **any IPC channel not in this set is rejected in the renderer before it reaches the main process.** Also exposes shorthand methods like `window.api.getProducts()`, `window.api.invoiceAddPayment()`, and `window.api.on*` event listeners for main→renderer pushes. |
| `ipcHandlers.js` | `module.exports = function registerIpcHandlers(ipcMain, db) {...}`. ~1800 lines. All CRUD logic lives here, keyed by channel name `<entity>:<action>` (e.g. `products:getAll`, `invoices:create`, `customers:txnCreate`). Every handler is wrapped by a local `wrap(fn)` helper that catches errors and returns `{ error: err.message }` instead of throwing across IPC. Handlers return `{ success: true, ... }` or `{ error: "msg" }` — **check for `.error` on every `window.api.invoke()` call site, don't assume success.** |
| `db.js` | Single-file SQLite DB (`erp.db`) lives in `%APPDATA%` (Electron's `app.getPath('userData')`). Creates all tables with `CREATE TABLE IF NOT EXISTS`, runs a versioned `MIGRATIONS` array (each `{ version, description, up(db) }`, sequential, idempotent — **never edit a past migration, only append**), then validates the live schema against `EXPECTED_SCHEMA` (a table→columns map) and surfaces any drift as a startup error dialog. Also has a `safeAddColumn()` helper for idempotent `ALTER TABLE`. Takes a pre-migration copy (`erp.db.pre-migration`, removed after success). **Migrations v1–v6 were deleted in 2.8.0** (every DB is at v6; the list now holds v7 only, numbering continues — never restart it) and a file older than v6 is refused at start-up before anything is changed. **v7 (shipped in 2.8.0, now FROZEN like every other) holds two parts:** the three `quick_sales` customer columns and a rebuild of `invoice_items` (`shared/invoiceItemsAdhoc.js`, a data migration: permanent backup, post-check that throws, idempotent). **The next migration is v8** (never edit v7). A new column goes in **three** places: the migration, `EXPECTED_SCHEMA` and the `CREATE TABLE`. See `docs/migrations.md` before touching schema. |

Also at the root: **`shared/`** (plain CommonJS used by BOTH the app and the tools / tests — `invoiceTotals.js` money rules + the ONE status function `computeInvoiceStatus`, `customerDetails.js` = cleaning of the quick-sale customer fields, `settleInvoices.js` = manual settle tool, `ledgerGuards.js` = the DB triggers), **`scripts/`** (`prod-readiness-report.cjs` read-only migration judge, `settle-invoices.cjs`), **`tests/`** (`unit/`, `integration/`). `package.json` `build.files` must keep `shared/**/*`.

### Background scheduler (`main.cjs`)

An hourly `setInterval` in `main.cjs` drives two things: it retries Marathi
transliteration for any product still missing one (in case the on-startup
batch failed due to no internet), and — only when the calendar day has
changed since the last check (tracked via an `app_state` row, not a cron
library) — re-runs the daily jobs: quick-sale cleanup, the notification
scanner (fires a native OS notification if new payment reminders appear),
and the overdue-invoice refresh. Markers in `app_state`
(`last_qs_cleanup`, `last_notification_scan`, `last_overdue_scan`) are
cleared on rollover so each job knows to run again for the new day. If you
add a new daily job, follow this same pattern rather than introducing a
separate timer.

### Frontend structure (`src/`)

Routing is hash-based (`createHashRouter`) because this ships as a packaged
desktop app (no server to handle history-mode routes). Each module route is
lazy-loaded. See `src/App.jsx` and `src/modules/modulesRouter.jsx` for the
route table, and `ls src/modules` for the current module list.

## Database schema (20 tables, 6 domains)

- **Master data:** `products` (soft-delete via `is_deleted`, Marathi transliteration fields), `customers`, `suppliers`
- **Invoicing:** `invoices`, `invoice_items`, `customer_maal_account` (credit/sales), `customer_jama_account` (debit/payments, can link to an invoice via `linked_invoice_id`)
- **Quick Sales:** `quick_sales`, `quick_sale_items`
- **Orders:** `customer_orders`/`customer_order_items`, `supplier_orders`/`supplier_order_items` (status: Placed/Received → In Progress → Completed)
- **Supplier ledger:** `supplier_maal_account` (purchases), `supplier_jama_account` (payments)
- **System:** `notifications` (has a `reminder_key` UNIQUE constraint used as an idempotency guard), `document_sequences` (per-doc-type counters that only go up — a number is never reused), `schema_version`, `app_state`, `users`

Full ER diagrams: `README.md` (Database Schema section).

### Important invariants

- **Linked-entry protection:** Maal/Jama entries auto-created by an invoice or order (e.g. an invoice's Maal entry, or an order's advance-payment Jama entry) are immutable — edits/deletes on them must be blocked and redirect the user to the parent invoice/order instead. Don't remove these guards.
- **Invoice Add Item → Price List is an explicit choice (2.8.0):** `planPriceListSync` (`src/utils/productUtils.js`) is the one rule; the tick-box next to the rate decides whether `products:update` / `products:create` run. Existing product → default **unticked** (a changed rate stays on the line only; a changed Unit then makes the line an ad-hoc line on the same code so the Unit survives reload); new product → default **ticked**, unticked = ad-hoc line. Never write to `products` from the add-item flow without that choice.
- **Invoice status lifecycle:** `awaiting_payment → partially_paid → paid`, with `overdue` computed from `payment_due_days` vs. today whenever there's no full payment yet. Recalculated by `recalculateInvoiceStatus()` in `ipcHandlers.js` any time payments or invoice totals change — call it rather than setting `status` directly.
- **Document numbers:** invoice/order/quick-sale IDs come from `document_sequences` counters (`E-n`, `QS-n`, `O-C-n`, `O-S-n`). The counter only goes up — a deleted number is **never reused** (older docs said "recycling"; the code never did that). New document types use the same table. A typed ledger number that a *future* invoice would receive is refused (`reservedFutureNumber` in `ipcHandlers.js`).
- **Ledger identity (2.7.0):** a manual ledger entry is addressed by its **row id + customer/supplier**; an invoice's own ledger row by (invoice number **AND** customer). Never look a ledger row up by number alone. Two DB triggers (`shared/ledgerGuards.js`) are dropped and re-created at every start — edit them only there.
- **Money (2.7.0):** rates up to 2 decimals, quantities 3, line amount 3 dp, invoice total rounded once (half-up) **in the backend** (`shared/invoiceTotals.js`); payments / ledger amounts / charges / advances are whole rupees (`WholeNumberInput`, `RateInput`, `formatRate`). The renderer never decides a stored total.
- **One status rule:** `computeInvoiceStatus` (in `shared/`) is the only place that turns payments into a status — used by `recalculateInvoiceStatus` and the overdue refresh.
- **Data migrations** (any future one that changes data, rules 7–8 of `docs/migrations.md`) run in their own transaction with a backup copy, post-checks that throw, and tests. Handlers also enforce the linked-entry guards — not only the UI.
- **Quick Sale customer details (2.8.0):** optional `customer_name` / `customer_mobile` / `customer_address` on `quick_sales` (no customer account, no ledger); the backend trims and caps them (`shared/customerDetails.js`); printed on the PDF's left under "TO" only when at least one is filled.
- **Quick Sale → Invoice (2.8.0):** the Quick Sale page navigates to `/invoice` with `{ fromQuickSale: { qsId } }` only (never customer data); the Invoice page copies the lines, remark and private flag, leaves the customer empty and clears the state with `navigate(..., { replace: true, state: {} })`. `invoices:create` takes optional `source_qs_id` (the quick sale is deleted in the same transaction). **A conversion never touches the Price List** (owner decision 2026-12-02): a copied line whose code is in the active Price List is a normal line at the quick-sale rate; every other line (hand-typed, or its product was deleted) is an **ad-hoc invoice line** — `invoice_items.is_temporary = 1` with its own `product_name / product_size / packing_type` (`shared/invoiceLineMeta.js`, `src/utils/quickSaleToInvoice.js`). `invoices:get` ignores the products join for such a line. There is no `new_product` any more and a soft-deleted product is never revived.
- **Invoice lines (2.8.0):** `invoice_items` has **no foreign key to `products`** (an ad-hoc line is not in the Price List), so `invoices:create` / `invoices:update` check in the backend that every NORMAL line names an existing product (a soft-deleted one counts — old invoices point at deleted products) and that an ad-hoc line has a name. A name typed on a quick sale / ad-hoc line is kept exactly (hyphens included, `capitalizeWordStarts`); only code-like legacy names are prettified (`prettifyCodeName`). On the Invoice page the Price List changes only when the box next to the rate is ticked (`planPriceListSync`).
- **Foreign keys are enforced** (`PRAGMA foreign_keys = ON`), and multi-table writes are wrapped in `db.transaction(...)` — follow that pattern for any new multi-insert flow.
- **`verbose: console.log`** on the DB connection is dev-only (`isDev` check) — don't reintroduce it unconditionally.

## NPM scripts

All standard scripts are in `package.json` (`dev`, `build`, `build:win`, `build:mac`, `build-react`, `lint`, `start`). Two things aren't obvious from the manifest alone:
- `npm run dev` has no watch/HMR loop — it's a full `vite build` + Electron relaunch each time.
- `postinstall` runs `electron-builder install-app-deps` to rebuild native modules (`better-sqlite3`) for Electron's Node ABI; skipping it causes native-module crashes at startup.

Tests exist: `npm test` (unit, plain Node, 204 tests) and `npm run test:integration:*` (run inside Electron today because `db.js` asks Electron for the data folder when it loads; `better-sqlite3` 13 itself is a Node-API addon that also loads in plain Node, verified 2026-12-29, so opening the DB by path is tracker item E2-3; the five **window** suites — sidebar, ledger-layout, date-input, dialog-focus, paper-dialog — open real windows, so run them once at the end of a change). Also `npm run lint` (0 errors expected), `npm run lint:a11y`, `npm run report:prod-readiness`. See `docs/testing.md`. A fix should come with a test, and a safety rule should be broken on purpose once to prove the test fails. `npm run test:integration:dist-smoke` runs the real built app (needs `npx vite build` first) and `npm run smoke:packaged` the packaged one (needs `npx electron-builder --dir -c.win.signAndEditExecutable=false`). Building needs **Node >= 22.12** (Vite 8, better-sqlite3 13). Window suites need the screen's focus: do not use the mouse / keyboard while they run.

## Design system

Primary blue `#004AC6`, container blue `#2563EB`, error `#DC2626`, surface
`#F2F4F6`, border tint `#C3C6D7`. Cards typically `bg-white rounded-xl border
border-[#C3C6D7]/10 shadow-sm`. Primary buttons use a blue gradient
(`linear-gradient(135deg, #004AC6 0%, #2563EB 100%)`) with
`shadow-lg shadow-[#004AC6]/20 active:scale-95`. Full reference: `docs/design.md`.

## Known active issues / conventions to preserve (see `docs/To-Do.md`)

- `savedRef.current = true` must be set immediately before `navigate()` in any
  confirmed-delete flow, so the `useBlocker`/`beforeunload` "unsaved changes"
  guards don't block the post-delete navigation.
- `isDirty` memos in Add*Account forms must treat any populated create-mode
  field (name/address/mobile) as dirty, not just `name`.
- Prefer clearing router `location.state` flags (e.g. `returnedFromOrder`) via
  the navigation API (`navigate(..., { replace: true, state: {} })`) rather
  than `window.history.replaceState`, so `useLocation()` observes the change
  and effects don't replay on unrelated re-renders.
- Pagination: Price List and the customer / supplier lists now load the whole matching list and page it on screen (jump to the edited row works there). Orders and Quick Sales lists still rely on the `returnedFromOrder` effect — see `docs/To-Do.md`.
- `window.history.replaceState` is still used in 6 places (lists, Invoice, Quick Sale). Moving them to the navigation API needs the scroll timers reworked first (an effect cleanup would cancel them) — see `docs/To-Do.md`.

## Working with the harness (every change goes through it)

Changes to application code, tests, schema or UI are made through the AGS harness: start with `/ags-deliver <what you want>` (or `/ags-deliver continue`). One main agent wears the analyst / architect / tester / developer hats through the `ags-*` skills, hands off through files in `.delivery/changes/CHG-nnn/`, stops at the owner's gates (G0 check-in, G1 analysis, G2 design + demo, G3 feedback, G4 accept) and uses ONE separate agent, `ags-reviewer`, twice per change. Hooks (`.claude/hooks/`, also for the PowerShell tool) block: application code or test edits outside the active change in the right stage and without the owner's recorded approval, locked baseline tests, edits to shipped migrations (v1-v7) and `safeAddColumn`, writes to database files / the live AppData folder, `git tag`, and unasked pushes; edits to the hook files ask the owner. Review #1 comes BEFORE the owner's G2 approval. `/ags-release` and `/ags-improve` are started by the owner only. Full guide: `docs/harness/README.md`. Gaps in the harness itself go to `.delivery/skill-feedback.md`.

## Documentation index

- `docs/harness/README.md` — the harness guide (process, roles, skills, hooks, rules, how to use)

- `docs/features.md` — full 200+ feature catalog
- `docs/design.md` — design system reference
- `docs/migrations.md` — how to author a `db.js` migration, the migration history (v1–v6 removed in 2.8.0) and how to verify an upgrade
- `docs/testing.md` — automated tests, tools and the manual test plan
- `docs/USER_GUIDE.md` — end-user guide
- `docs/TRACKER.md` — **the live board** (status of every item, approvals log, decisions log, release board + build gate). Update it at the end of every slice and when the owner gives a new instruction. **No git tags are used for releases** (owner decision 2026-12-27). Look/UI changes are shown to the owner and approved BEFORE they are implemented; the Jama | Maal side-by-side ledger layout is frozen.
- `docs/To-Do.md` — the detailed specs behind the tracker (still to implement, open audit findings, deferred items)
- `docs/RELEASE_NOTES_2.7.0.md` — what changed in 2.7.0 and how to upgrade
- `docs/RELEASE_NOTES_2.7.1.md` (printing fix) and `docs/RELEASE_NOTES_2.8.0.md` (quick-sale customer details, Convert to Invoice with ad-hoc lines, migrations v1–v6 removed; **released**, so v7 is frozen and the next migration is v8)
- `docs/code_review_findings.md` (status of every finding), `docs/code_review_plan.md` — production-readiness audit

## Planned features (not yet implemented — see full specs before starting)

These are fully-specced implementation plans for future work. **Do not start
either of these unless the user explicitly asks for it** — they're recorded
here as a roadmap, not a current task.

### Supplier Bill Scanner (OCR)

Full 9-phase implementation plan: `docs/bill-scanner-implementation.md`.

A supplier-only wizard (Upload → Scanning → Match → Preview → Confirmed) that
lets a user photograph a physical supplier bill, extracts line items via
offline OCR (`ppu-paddle-ocr` / PaddleOCR PP-OCRv5 via ONNX Runtime, plus
`sharp` for preprocessing), fuzzy-matches them against the `products` table,
and pushes the result as a `supplier_maal_account` entry — replacing manual
re-typing. New tables: `supplier_bills`, `supplier_bill_items`. OCR models
download on first use (same pattern as the Vosk voice model) and cache in
`userData/ocr-models/`. New bill IDs (`B-1`, `B-2`, ...) follow the existing
`document_sequences` recycling pattern.

### Voice Input

Full 6-phase implementation plan: `docs/voice-input-implementation.md`.

Adds a mic button to the AddItemForm on four pages (Invoice, Quick Sales,
Customer Order, Supplier Order) using `vosk` for fully offline speech
recognition (small English-India model, downloaded on first use). Speech is
parsed into product/qty/packing/rate(or remark) fields, fuzzy-matched against
`products` (same Levenshtein + word-overlap approach as the bill scanner),
and used to populate the existing manual form fields exactly as if the user
had typed them — voice input never bypasses existing price-sync/validation
logic, it only sets field values. Critical rule: if the user speaks a rate,
use it; if not, fall back to the product's `selling_price` from the DB —
either way, just populate the field and stop, no DB writes from voice code
directly. New files: `src/utils/voiceParser.js`, `src/utils/voiceMatcher.js`,
`src/utils/voiceVocabulary.js`, `src/components/VoiceInput.jsx`.
