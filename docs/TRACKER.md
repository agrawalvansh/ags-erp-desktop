# AGS ERP Desktop — TRACKER (the live board)

*The "Jira in a file". Updated at the end of every slice (one page = one PR) and whenever you give a new instruction. Detailed specs stay in `docs/To-Do.md` and the implementation docs; every row below links its source ID. Plan of record: page-by-page cleanup (look + UX + backend + To-Do items + tests). No git tags are used for releases.*

**Status values:** `Backlog` · `Ready` · `In progress` · `Awaiting your approval` · `In review` · `Done` · `Parked`
**Last updated:** 2026-12-28

---

## 1. Dashboard

| | |
|---|---|
| **Released** | 2.8.0 (merged to `main`, PR #1). Production runs 2.8.0 |
| **Next release** | 2.9.0 — Foundation + P1–P3 (migration v8) |
| **Current epic** | E0 Close 2.8.0 is **done**. Next: E1 Foundation (starts with F-A backend foundation on a branch) |
| **Waiting on you** | Supplier ledger decimals decision (D-3, default: up to 2 decimals) |
| **Next build starts** | When the build gate in section 5 is met **and you say so** |

---

## 2. Epics and items

### E0 — Close 2.8.0 (Phase 0, direct to `main`, no tag)
| ID | Item | Type | Source | Status | Notes |
|---|---|---|---|---|---|
| E0-1 | Docs say v7 frozen / next migration v8; 2.8.0 notes say released | chore | — | Done | `.claude/CLAUDE.md`, `docs/migrations.md`, `docs/RELEASE_NOTES_2.8.0.md`. `docs/To-Do.md` header left as is (your pending edit) |
| E0-2 | Green baseline of every check on clean `main` | chore | — | Done | `docs/audit/baseline-results.md` |
| E0-3 | Create this tracker | chore | — | Done | |
| E0-4 | `.gitignore`: track harness + `.claude` project files; keep `.claude/.me/`, `settings.local.json`, `skills-lock.json` ignored | chore | — | Ready | |
| E0-5 | Privacy check of the tracked `docs/erp.db` | chore | To-Do D8 | Done | **Owner confirmed 2026-12-28:** `docs/erp.db` is hand-made test data only; the real-data copy used for testing is `docs/erp-PROD.db`, which is git-ignored. Nothing to remove |
| E0-6 | Commit and push Phase 0 to `main` (no tag) | chore | — | Done | Commit `5c1c4f3` on `main`, no tag. Includes your pending docs (`To-Do.md` edit, `created-updated-at-implementation.md`, `whatsapp-send-implementation.md`), updated to match this plan |
| E0-7 | Baseline recorded: 204 unit + all integration suites green; 2 window suites flaky on first run (screen/focus), green on re-run | chore | — | Done | `docs/audit/baseline-results.md` |

### E1 — Foundation (Phase 1)
| ID | Item | Type | Source | Status |
|---|---|---|---|---|
| F-A1 | `ipc/` folder + thin `ipcHandlers.js` facade + `ipc/common.js`; repoint 3 source-text tests | chore | F-02 | Backlog |
| F-A2 | Transactions around payment/ledger writes + status recalculation; `maalCreate` number burn | bug | A-19 | Backlog |
| F-A3 | 4 missing indexes | chore | C-04 | Backlog |
| F-A4 | `main.cjs` bugs: duplicate `second-instance`, stray `process.exit(0)`, timers never cleared | bug | B-07 | Backlog |
| F-A5 | Uniform response envelope + `src/api/client.js` | story | E-01, E-13 | Backlog |
| F-A6 | `shared/ledgerAmount.js` — customer whole rupees > 0, supplier ≤ 2 decimals > 0, backend-enforced | story | A-08, D4 | Backlog |
| F-B1 | Migration v8 `created_at` / `updated_at` (triggers) | story | T1 | Backlog |
| F-C1 | `src/styles/tokens.css` with today's exact values + raw-colour ratchet test | story | G-01 | Backlog |
| F-C2 | `DataGrid` (TanStack Table) + `useListPage` + `src/ui/` starter primitives | story | T1/G-07 | Backlog |
| F-D1 | `npm run verify`; shared test helpers; test matrix; coverage; Playwright spike | chore | — | Backlog |
| F-D2 | Harness-lite in `.claude/` (conductor, skills, hooks with tests) | chore | — | Backlog |

### E2–E10 — Pages (Phase 2). Each page has a look-approval gate (see section 4).
| Epic | Page | To-Do items in the same change | Status |
|---|---|---|---|
| E2 / P1 | Customer + Supplier account lists | N8, F6, D6, E-19, A-21, G-07, A-13 | Backlog |
| E3 / P2 | Add/Edit customer & supplier + ledger entry forms | F5, E-07, A-16, unsaved-changes rules | Backlog |
| E4 / P3 | Account detail / ledger (**Jama \| Maal side-by-side layout FROZEN**) | E-14, E-18, G-11, E-13, S1, A-04, E-20 | Backlog |
| E5 / P4 | Price List + product form | E-08, A-22, A-23, A-25, A-26, A-27, G-10, D-01 | Backlog |
| E6 / P5 | Quick Sales | N9, N11, A-18 hardening, D6 | Backlog |
| E7 / P6 | Customer + Supplier Orders (migration v9 `linked_order_id`, both sides) | F4, A-12, A-14, A-05, A-15, E-23 | Backlog |
| E8 / P7 | Invoice | F4, F7 (date only), A-24, A-11, A-28, E-24, E-01, G-06, E-21, D6, F3 | Backlog |
| E9 / P8 | Notifications + reminders | N3, A-09, E-15, A-29, F3 | Backlog |
| E10 / P9 | App shell (`main.cjs` split, dialogs, backups) | N2, G-03, G-04/05/06/08, E-16, B-02/04/05/07, N12 picks | Backlog |
| E11 | **Send on WhatsApp** from the shared print dialog (`PrinterSelectionModal` + `usePdfActions`; recipient line on Invoice, Quick Sale, both Orders, both ledgers) — spec: `docs/whatsapp-send-implementation.md` | F11 — built right after P7 Invoice; look of the new button is shown for approval like every page | Backlog |

---

## 3. Inbox (new instructions from you land here first, then get triaged into a page)

| Date | What you asked | Triaged to |
|---|---|---|
| — | *(empty)* | |

---

## 4. Approvals log (every look proposal needs your OK before it is implemented)

| Date | Page | Proposal (link / screenshots) | Your decision |
|---|---|---|---|
| — | *(none yet)* | | |

Standing approvals: **Jama / Maal side-by-side tables stay exactly as they are** (2026-12-27). Look changes elsewhere are wanted but shown first.

## Decisions log

| Date | Decision | By |
|---|---|---|
| 2026-12-27 | Work page by page; each page = look + UX + backend + To-Do items + tests in one PR | You |
| 2026-12-27 | Out of scope this cycle: F9 Bill Scanner, F10 Voice, F1 GST, F2 Stock | You |
| 2026-12-27 | N10 closed — TO block prints English only. F7: payment line shows just the date | You |
| 2026-12-27 | A-18 (30-day quick-sale auto-delete) stays; hardening added (clock guard, local date, log of what was deleted) | You + me |
| 2026-12-27 | Phase 0: push straight to `main`; **no tags for any release** | You |
| 2026-12-27 | Supplier ledger needs full linking (v9 `linked_order_id`) like customers; amount rules enforced in the backend | You |
| 2026-12-27 | Installs from the planned list (TanStack Table, c8, Impeccable pinned, Playwright if the spike works) are pre-approved; anything else asks | You |
| 2026-12-28 | `docs/erp.db` is hand-made test data; the real-data copy is `docs/erp-PROD.db` (git-ignored) | You |
| 2026-12-28 | Push all pending docs with Phase 0 (To-Do edit, created/updated-at plan, WhatsApp plan) and update them to match this plan | You |
| 2026-12-28 | WhatsApp send (F11) is scheduled: after P7 Invoice, release 2.11.0. Created/updated-at (T1) is Foundation item F-B1 (v8). N8 goes into 2.9.0 (T2 decided) | You + me |
| D-3 (open) | Supplier ledger amounts: up to 2 decimals (my default) or whole rupees? | You |

---

## 5. Release board and build gate

| Release | Contents | Migration | State |
|---|---|---|---|
| **2.8.0** | Quick-sale customer details, Convert to Invoice (ad-hoc lines), migrations v1–v6 removed, dependency upgrade, Price List tick-box | v7 | **Released** |
| **2.9.0** | Foundation (E1) + P1 lists + P2 forms + P3 ledger | v8 | Planned |
| **2.10.0** | P4 Price List + P5 Quick Sales + P6 Orders | v9 | Planned |
| **2.11.0** | P7 Invoice + P8 Notifications + P9 App shell + **E11 Send on WhatsApp** | — | Planned |

**Build gate (all must be true before a build starts, and the build starts only on your word):**
1. Every item of the release is `Done`; no open P0/P1 finding.
2. `npm run verify` green (lint, a11y lint, unit, integration, window suites last).
3. Your owner checks for the release (checklists in `docs/testing.md`) passed.
4. Real-copy rehearsal of any migration: `npm run report:prod-readiness` with `COMPARE_DB` → 0 FAIL.
5. `npx vite build` + `npm run smoke:packaged` pass. (Installer: `npm run build:win` needs Windows Developer Mode or an elevated terminal — see To-Do R4.)

---

## 6. Done so far (seeded from `docs/To-Do.md` and the release notes)

| Release | What | Verified |
|---|---|---|
| 2.7.0 | Money rules (3-dp lines, one half-up rounding, whole-rupee payments), ledger identity, one invoice-status function, settle tool, migrations v2–v6, DB triggers | Owner sign-offs 2026-11-30 (CHG-001, 002, 019, 020, 026, 026b, 033) |
| 2.7.1 | Printing fix | Real prints passed 2026-12-01 (N4a) |
| 2.8.0 | N5 Quick-sale customer details (CHG-037) · N6 migrations v1–v6 removed (CHG-036) · N7 Convert Quick Sale → Invoice with ad-hoc lines (CHG-038) · N1 dependency upgrade (CHG-039) · Price List changes only when the tick-box is ticked (2026-12-04) | Owner checks; merged via PR #1 |

---

## 7. Parked / out of scope this cycle
F9 Bill Scanner · F10 Voice input · F1 GST · F2 Stock · N10 (closed) · T4 code signing / update path · C-03 money REAL/CHECK (design first) · D1–D3 old-data decisions · R3, N4 real-world tests (yours) · login hard-coding (auth is out of scope per To-Do §8) · React Compiler.

## 8. Command cheat-sheet

| Purpose | Command |
|---|---|
| Unit tests | `npm test` |
| Lint / accessibility lint | `npm run lint` · `npm run lint:a11y` |
| Build the UI | `npx vite build` |
| Integration (inside Electron) | `npm run test:integration:<name>` (list in `package.json`) |
| **Window suites** (open real windows — hands off keyboard/mouse) | `test:integration:` `sidebar`, `ledger-layout`, `date-input`, `dialog-focus`, `paper-dialog` |
| Real built app / packaged app | `npm run test:integration:dist-smoke` · `npm run smoke:packaged` (needs `npx electron-builder --dir -c.win.signAndEditExecutable=false`) |
| Upgrade rehearsal on a COPY of real data | `npm run report:prod-readiness` with `COMPARE_DB` (never the live DB) |
| Run the app | `npm run dev` |
