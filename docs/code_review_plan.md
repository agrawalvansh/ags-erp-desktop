# AGS ERP Desktop — Production-Readiness Review Plan (v2)

> **Status (November 2026, release 2.7.0):** the audit this plan describes was executed (October 2026) and its findings are in `docs/code_review_findings.md`. Remediation is **partly done**: WP0–WP2 (safety net, money and status correctness, ledger guards), the Price List / customer-list part of WP4, most of WP5 (forms, quantities), the testing part of WP8 and the shared-module part of WP7 shipped in 2.7.0; WP6 (Electron upgrade, security hardening), WP7 de-duplication, WP7a/b/c design tokens and shared dialogs, and WP9 (packaging, signing) are open. The status of **every finding** is in §0 of the findings file; everything still to do is in `docs/To-Do.md`. A final read-only review of the whole 2.7.0 diff was run before the release (three reviewers plus a security pass); its results are in the release notes. The text below is the original plan, kept for reference.

> **Mode:** READ-ONLY deep audit. No source files are modified during the audit.
> **Output:** `docs/code_review_findings.md` (every issue, ID'd, severity-ranked, with file:line, evidence, fix, verification).
> **Then:** fix the codebase one work package at a time (see Remediation roadmap in the findings file).

---

## Prompt to give Sonnet 5.5

```
You are a principal engineer (20+ years: Electron, React, Node, SQLite, accounting systems) doing a
production-readiness audit of AGS ERP Desktop — an offline-first inventory/invoicing/double-entry
accounting app for a real retail shop. Money and ledgers are involved, so correctness beats style.

1. Read CLAUDE.md and docs/code_review_plan.md (this file) completely.
2. Execute every task in Phases A–G (skip B1 auth; skip voice/OCR), following the "Execution protocol"
   below. Phase G is a full UI/UX audit against docs/design.md and src/index.css tokens: the goal is one
   flawless, identical UX on every page. READ-ONLY: do not modify any source file. Only
   docs/code_review_findings.md may be written.
3. Read every file in the "Critical files" list fully, line by line. No sampling.
4. Write findings to docs/code_review_findings.md after EACH phase (so progress survives context limits).
5. No speculative findings. If it cannot be proven statically, tag it Needs-runtime-check with exact steps.
6. Finish with the executive summary, verdict (Go / Go-with-conditions / No-go), and the remediation roadmap.
```

---

## Context

The original plan was a read-only 11-task audit. It has been superseded because it:

- audited files that do not exist (`voiceMatcher.js`, `billMatcher.js`, `billOcr.js` — voice/OCR are *planned* features per CLAUDE.md);
- lacked tasks for **money/ledger integrity**, **SQLite durability (WAL, busy_timeout)**, **Electron hardening**, **migration safety**, **backup/recovery**, **packaging/release**, **crash logging**;
- had no per-finding evidence rule, verification step, or fix ordering.

Measured size: `ipcHandlers.js` 1782 lines (~77 handlers), `db.js` 474, `main.cjs` 637, `preload.js` 192, frontend ~16.5k lines. Largest: `Invoice.jsx` 2437, `SupplierAccountDetail.jsx` 1241, `BuyerAccountDetail.jsx` 1214, `CreateQuickSales.jsx` 1207, `AddCustomerOrder.jsx` 859, `AddSupplierOrder.jsx` 856.

## Early red flags already spotted (seed the audit — confirm each with evidence)

| Seed | Where | Why it matters |
|---|---|---|
| ~~Auth~~ | — | **Out of scope (owner decision). Do not report login/hashing/credential/session findings.** |
| **Hardcoded hex colours everywhere** (`text-[#434655]` ×453, `bg-[#F2F4F6]` ×145, `text-[#004AC6]` ×106; two reds `#BA1A1A` vs `#DC2626`) although `src/index.css` already defines CSS tokens | `src/**/*.jsx` vs `index.css:5-30` | Tokens exist but are bypassed → inconsistent theming |
| Font loaded from **Google Fonts** `@import` in an offline-first app | `src/index.css:2` | Falls back to system font offline → bundle Inter locally |
| `docs/design.md` (854 lines) is the UI contract but nothing enforces it | `docs/design.md` | Audit must measure every page against it (Phase G) |
| `webPreferences` has no `sandbox: true`, no CSP, no `setWindowOpenHandler` / `will-navigate` guard, no permission handler | `main.cjs:474-480` | Defence-in-depth missing |
| `ORDER BY ${sortBy} ${dir}` interpolation | `ipcHandlers.js:135, 320` | SQL injection unless strictly allowlisted (commit 41ab708 claims validation — verify) |
| Marathi transliteration logic **duplicated** | `main.cjs:350`, `ipcHandlers.js:169` | Divergence; network call from main thread |
| Stale `asarUnpack: "backend/**/*.db"`; narrow `files` whitelist | `package.json` build block | Packaged app may be missing files / wrong layout |
| `license: ISC` in package.json vs MIT in LICENSE/CLAUDE.md | `package.json` | Metadata inconsistency |
| No WAL / `busy_timeout` / `synchronous` pragma | `db.js:15` sets only `foreign_keys` | Corruption/lock risk on crash or synced folders |
| `docs/erp.db` is the owner's **testing DB** | `docs/` | Not a finding. Never modify in place; copy to scratchpad for `EXPLAIN QUERY PLAN` / sample data |
| `docs/To-Do.md` referenced by CLAUDE.md does not exist | `docs/` | Doc drift |
| Several startup `setTimeout`s + hourly `setInterval` doing sync SQL on main thread | `main.cjs:447,498,559,569,589` | Startup jank; overlapping runs |
| No automated tests | repo | Money logic unguarded against regressions |

---

## Execution protocol (read-only)

1. **Read order (fully, line by line):** `db.js` → `ipcHandlers.js` → `main.cjs` → `preload.js` → `src/AuthContext.jsx`, `Layout.jsx`, `App.jsx`, `modulesRouter.jsx` → `src/utils/*`, `src/hooks/*` → shared components → module pages → PDF generators → config (`package.json`, `vite.config.mjs`, `eslint.config.mjs`, `index.html`).
2. **Every finding records:** ID, severity, category, file:line(s), evidence (quoted ≤5 lines), failure scenario (concrete input → wrong result), recommended fix (code-level), effort (S/M/L), how to verify.
3. **No speculative findings.** Unsure → `Needs-runtime-check` + exact steps.
4. **Allowed read-only commands:** `npm audit`, `npx eslint .`, `npx knip` / `npx depcheck`, `sqlite3 .schema` / `EXPLAIN QUERY PLAN` against a **copy** of the DB in the scratchpad (never the live `erp.db`, never `docs/erp.db` in place).
5. Cross-check each handler against its renderer call sites (`window.api.invoke` / shorthand methods) and against `ALLOWED_CHANNELS` in `preload.js`.
6. Write the report incrementally after each phase.

---

## Audit phases (A–G, 27 tasks; B1 skipped)

### Phase A — Data integrity & business logic (highest priority)
- **A1 Money & numeric correctness:** column types for amounts (REAL vs integer paise); float accumulation in totals/GST/round-off/balances; `parseFloat`/`Number` on user strings → NaN/Infinity/negatives stored; rounding consistent across backend, frontend **and** PDFs.
- **A2 Ledger double-entry invariants:** every Maal/Jama path (invoice, order advance, quick-sale, manual entry, edit, delete) keeps balance == sum of entries; linked-entry immutability guards intact on **all** edit/delete paths; no path bypasses `recalculateInvoiceStatus()`.
- **A3 Invoice lifecycle:** `awaiting_payment → partially_paid → paid` + `overdue`; zero-total invoice, overpayment, payment edit/delete, invoice edit after payments, date/timezone handling for `payment_due_days`, overdue refresh idempotency.
- **A4 Document ID sequences & recycling:** `document_sequences` races, recycled-ID pool correctness, deleting non-highest docs, unique collisions, `O-C-`/`O-S-` formats, delete→create→delete behaviour.
- **A5 Transactions & atomicity:** every multi-table write in `db.transaction`; partial-failure rollback; `await` inside a better-sqlite3 transaction (bug); soft-delete (`is_deleted`) filter present in **every** product query/join/report.
- **A6 Edge-case matrix:** empty ledgers, zero-item docs, 1000+ line items, very long names, Unicode/Marathi/emoji, negative/zero/huge qty & rate, duplicate product codes, deleting products referenced by history.

### Phase B — Security & Electron hardening
- **B1 Authentication: SKIPPED (owner decision).** Do not audit login, password hashing, default credentials, sessions or the `users` table.
- **B2 IPC surface:** `ALLOWED_CHANNELS` ↔ registered handlers diff (both directions); per-handler payload validation (type, range, length, enum); `sortBy`/`dir`/`limit`/`offset` allowlists; dynamic SQL; `wrap()` with async + sync handlers; error messages leaking SQL/paths.
- **B3 Electron hardening:** `sandbox`, `webSecurity`, CSP, `setWindowOpenHandler`, `will-navigate`, permission handler, `shell.openExternal`, devTools in prod, single-instance lock, Electron 37 patch currency & CVEs.
- **B4 Renderer XSS / injection:** `dangerouslySetInnerHTML`, string-built HTML for printing, filename/CSV injection, PDF/print temp-file paths (`node-pdf-printer`).
- **B5 Secrets, logging, PII:** customer data in console/logs; where logs go in prod; hardcoded secrets/URLs; `.gitignore` coverage (`*.db`, backups, `release/`, `dist/`).
- **B6 Network egress:** Marathi transliteration to `inputtools.google.com` — timeout, failure handling, data sent, offline behaviour, dedupe the two copies, opt-out.

### Phase C — Database, migrations, backup, recovery
- **C1 SQLite configuration:** `journal_mode=WAL`, `synchronous`, `busy_timeout`, DB path (OneDrive/synced folders are hazardous), `PRAGMA integrity_check` at startup, clean close on quit.
- **C2 Schema & indexes:** `EXPECTED_SCHEMA` vs real `CREATE TABLE`; NOT NULL/CHECK/UNIQUE/FK + `ON DELETE` rules; missing indexes per WHERE/ORDER/JOIN (verify with `EXPLAIN QUERY PLAN` on a 50k-row synthetic copy); composite indexes for list filters.
- **C3 Migrations:** idempotent, ordered, never edited; mid-migration failure + restore-from-backup actually works; downgrade (older build vs newer DB); `safeAddColumn`; backup rotation/retention, disk-full, backup verified before migrating.
- **C4 Backup/restore feature:** user-visible backup/restore/export? corruption recovery; behaviour if `erp.db` is missing/locked/read-only; first-run vs upgrade.
- **C5 Unbounded & N+1 queries:** table of every query with LIMIT status and 5–10-year growth projection; server-side pagination actually used by each list page; N+1 loops; `recalculateInvoiceStatus` call count in loops; overdue/notification scanners batching.

### Phase D — Main process, lifecycle, performance
- **D1 Startup & scheduler (`main.cjs`):** startup `setTimeout` ordering, sync work before `show()`, hourly interval re-entrancy guard, `app_state` marker logic across midnight/DST/clock changes, per-job error isolation, `unhandledRejection`/`uncaughtException`, graceful `before-quit`.
- **D2 Blocking operations:** sync fs, large IPC payloads (structured-clone cost), PDF/print generation location, `NotoSansDevanagari.js` size, `jspdf` memory growth.
- **D3 Crash & observability:** persistent rotating error log; `ErrorBoundary` coverage; IPC error → user-visible toast; diagnostics export.

### Phase E — Frontend correctness & performance
- **E1 State/effects:** every `useState`/`useEffect` in `Invoice.jsx`, `CreateQuickSales.jsx`, `ListQuickSales.jsx`, `Add*Order.jsx`, `*AccountDetail.jsx`, `PriceList.jsx`, `NotificationsPage.jsx`; deps arrays, stale closures, derived state without `useMemo`, whole-list re-render on row edit, debounce (`useDebounce`), infinite-loop risk.
- **E2 Leaks:** `window.api.on*` cleanup (NavBar notification count, Layout transliteration progress), timers, `useGlobalShortcuts`, click-outside handlers in dropdowns, blob/object-URL revocation for PDFs.
- **E3 Form safety:** double-submit guards on every Save/Add Payment/Delete; `savedRef` + `useBlocker` consistency; `isDirty` rules in `Add*Account`; `location.state` clearing convention; pagination-after-edit bug; shortcut conflicts; `.error` checked at **every** `window.api` call site (tabulate).
- **E4 Routing:** lazy hash routes, deep link to missing record (`RecordNotFound`), back-button/blocker behaviour. (No auth-gating review.)
- **E5 Printing & PDFs:** `generateInvoicePDF/OrderPDF/QuickSalePDF/PriceListPDF` — rounding parity with backend, multi-page tables, Marathi font fallback, long-text overflow, printer-selection failure, temp-file cleanup.
- **E6** → superseded by Phase G.

### Phase G — UI/UX consistency & best practices (IN SCOPE — goal: flawless, identical UX on every page)
Method: build a **page × criterion conformance matrix** (every page/component in `src/modules`, `src/pages`, `src/components` vs each criterion; cell = Pass / Deviation + file:line). Baseline contract = `docs/design.md` + CSS tokens in `src/index.css`; where the doc is silent or contradicts code, flag both and recommend one canonical rule. Deviations that harm core POS/invoice/data-entry flows are P1, others P2/P3.
- **G1 Tokens & theming:** raw hex vs CSS variables (inventory every distinct colour, spacing, radius, shadow, font-size; propose Tailwind `@theme` tokens); duplicate semantic colours; z-index scale vs design.md §12; local bundling of Inter (no Google Fonts) and Devanagari fallback.
- **G2 Typography & number formatting:** heading/label/body scale, weights, truncation of long names, right-aligned amounts, `tabular-nums`, consistent ₹ formatting/decimals/Indian digit grouping.
- **G3 Page layout archetypes:** each page matches list / simple-form / full-width-editor (design.md §5): header, back button, action placement, max-widths, padding, card style, sticky bars; behaviour at 1280×720, 1366×768, 1920×1080, restored vs maximised, 125–150 % Windows scaling.
- **G4 Controls:** buttons (primary/secondary/delete/icon; hover/active/focus/disabled/loading), inputs, `SelectDropdown` vs `SearchableDropdown` vs native `<select>` (flag one-offs), date inputs, number inputs (step/min, wheel-scroll change, paste) — one canonical component per control.
- **G5 Tables & lists:** header style, row height, hover, sort indicators, alignment, sticky header, empty row, pagination footer parity (design.md §6, §8), page-size consistency, keyboard navigation, row-action placement.
- **G6 Forms & validation UX:** required markers, inline vs toast errors, wording/tone, validation timing, focus-first-invalid, Enter/Tab/Esc, `NavigationWarningModal` used identically on every form, disabled-while-saving, success feedback.
- **G7 Feedback patterns:** toasts (design.md §16 format, duration, position, dedupe), modals (§9; shared `DeleteConfirmModal`, focus trap, Esc, backdrop rule, scroll lock), loading (§19), empty (§18), error (§13), `ErrorBoundary`, not-found screens; no native `alert/confirm` (currently 0 — keep).
- **G8 Navigation & shortcuts:** NavBar active state, back-behaviour consistency, `useGlobalShortcuts` + `ShortcutsModal` accuracy (every documented shortcut works on every page, no conflicts with typing), tab order, scroll restoration.
- **G9 Accessibility (WCAG 2.1 AA, desktop subset):** compute contrast ratios for every text/background token pair; visible focus ring; keyboard-only completion of invoice / quick-sale / payment flows; ARIA labels for icon-only buttons; dialog roles; label association; `prefers-reduced-motion`; hit-target size; semantic table markup.
- **G10 Interaction polish & perceived performance:** consistent transition durations and `active:scale-95` use, layout shift on load, debounced search, virtualisation need at 5k+ rows, save latency feedback, print/PDF totals parity with screen.
- **G11 Content & localisation:** terminology consistency (Maal/Jama vs Credit/Debit, Customer vs Buyer), DD/MM/YYYY via `dateUtils.js` everywhere, shared currency/number formatter reuse, Marathi/English mix, typos.
- **G12 Shared-component adoption:** places re-implementing what `src/components/*` already provides; propose new shared primitives (PageHeader, DataTable, FormField, ConfirmDialog, AmountText, EmptyState, StatusBadge, Pagination) with the pages they would replace.
- **Extra deliverables (findings §3):** UI/UX conformance matrix, distinct colour/spacing inventory, recommended shared-component table.

### Phase F — Maintainability, build & release
- **F1 Duplication:** Buyer/Supplier account pages, Customer/Supplier orders, customer/supplier handler blocks (propose split of `ipcHandlers.js` into `handlers/<domain>.js`), PDF generators, pagination/sort/search hook; estimate % duplicated; rank extractions by risk reduction.
- **F2 Dead code & deps:** unused imports/exports/handlers/channels; commented blocks; magic numbers → constants; `npm audit`, `knip`/`depcheck`, outdated majors (Electron, electron-builder 24, Vite, React Router, better-sqlite3 ABI), `node-pdf-printer` maintenance/licence.
- **F3 Packaging & release:** `files`/`asarUnpack` correctness (stale `backend/**`, native-module unpack for `better-sqlite3`), code signing, NSIS upgrade-in-place preserves `userData`, uninstall data policy, auto-update (none today), versioning process, mac build viability, `license` field, icon assets, `postinstall` rebuild.
- **F4 Testing & CI gaps:** minimum safety net — Vitest for pure money/ID/status logic, handler integration tests on in-memory better-sqlite3, migration test from every historical schema version, one Playwright-Electron smoke (login → invoice → payment), ESLint in CI. Output a concrete test backlog.
- **F5 Documentation drift:** CLAUDE.md/README vs reality (missing `docs/To-Do.md`, handler count, table count), `docs/testing.md` accuracy, add a release runbook.

---

## Severity scale

| Sev | Meaning | Release rule |
|---|---|---|
| **P0 Blocker** | Data loss/corruption, wrong money, auth bypass, crash on start, SQLi/RCE | Must fix before any prod use |
| **P1 High** | Wrong behaviour in a common flow, realistic security weakness, perf cliff at plausible scale, unrecoverable failure | Fix before release |
| **P2 Medium** | Edge-case bug, validation gap, leak, major duplication | Schedule soon after release |
| **P3 Low** | Smell, dead code, minor UX, docs | Backlog |
| **Info** | Observation / confirmed-good practice | — |

## Deliverable structure (`docs/code_review_findings.md`)

1. Executive summary: verdict, counts per severity, top-10 risks, riskiest files.
2. Findings tables per severity: `ID | Phase.Task | Title | File:Line | Evidence | Failure scenario | Fix | Effort | Verify`.
3. Cross-cutting matrices: IPC channel ↔ handler ↔ call-site ↔ validation; money-flow map; query inventory (LIMIT/index); effect/listener inventory.
4. "Verified good" list.
5. Remediation roadmap (work packages below), each with scope, files, risk, proving test, dependency.
6. Closing line with counts and recommended first work package.

### Remediation work packages (fix one at a time, in order)

| WP | Scope |
|---|---|
| WP1 | Security quick wins: sandbox/CSP/navigation guards, sort allowlists, IPC payload validation (no auth work) |
| WP2 | DB durability: WAL, busy_timeout, integrity check, backup verification, DB location |
| WP3 | Money & ledger correctness: integer paise or rounding policy, shared calc module, invariants |
| WP4 | Handler validation layer, `wrap()` hardening, split `ipcHandlers.js` |
| WP5 | Scheduler/main-thread hygiene + persistent logging |
| WP6 | Frontend leaks, double-submit, stale-effect fixes |
| WP7 | Duplication extraction (shared AccountDetail, pagination hook, PDF base) |
| WP7a | Design tokens + locally bundled font |
| WP7b | Shared UI primitives (from G12) |
| WP7c | Page-by-page UI/UX conformance pass (from Phase G matrix) |
| WP8 | Tests + CI safety net |
| WP9 | Packaging, signing, updates, release docs |

## Critical files

- **Backend:** `db.js`, `ipcHandlers.js`, `main.cjs`, `preload.js`
- **Frontend core:** `src/AuthContext.jsx`, `src/Layout.jsx`, `src/pages/NavBar.jsx`, `src/pages/login.jsx`, `src/hooks/*`, `src/utils/productUtils.js`
- **Heavy pages:** `src/modules/invoice/Invoice.jsx`, `quick-sales/CreateQuickSales.jsx`, `accounts/{Buyer,Supplier}AccountDetail.jsx`, `orders/Add{Customer,Supplier}Order.jsx`, `priceList/PriceList.jsx`, `notifications/NotificationsPage.jsx`
- **PDFs:** `generateInvoicePDF.js`, `generateOrderPDF.js`, `generateQuickSalePDF.js`, `generatePriceListPDF.js`
- **Config:** `package.json`, `vite.config.mjs`, `eslint.config.mjs`, `index.html`

## Audit completeness checks

- Every critical file is cited at least once (or marked "reviewed, no findings").
- IPC diff table has zero unexplained rows.
- Every `window.api` call site appears in the `.error`-handling table.
- `npm audit`, `eslint`, dep-usage outputs attached verbatim in an appendix.
- Every P0/P1 has a reproducible failure scenario or a `Needs-runtime-check` tag with steps.

## Verification after remediation (per work package)

`npm run lint`; manual flows from `docs/testing.md` via `npm run dev`; new automated tests; for packaging, `npm run build:win` and install-upgrade over a previous version with a populated DB.

## Scope notes

- **Out of scope:** authentication; voice input and bill scanner/OCR (Phase 2 release — do not audit their docs or list findings; one Info line if stray unfinished code exists).
- **In scope:** UI/UX consistency and best practices (Phase G).
- `docs/erp.db` is the owner's testing DB — not a finding; copy before using.
