# AGS ERP Desktop — TRACKER (the live board)

*The "Jira in a file". Updated at the end of every change and whenever you give a new instruction. Detailed specs stay in `docs/To-Do.md` and the implementation docs; every row links its source ID and (once opened) its `CHG-nnn`. Plan of record: harness first, then the test suite, the backend, and the UI in logical clusters; every change goes through the harness (`docs/harness/README.md`). No git tags are used for releases.*

**Status values:** `Backlog` · `Ready` · `In progress` · `Awaiting your approval` · `In review` · `Done` · `Parked`
**Last updated:** 2026-12-28

---

## 1. Dashboard

| | |
|---|---|
| **Released** | 2.8.0 (merged to `main`, PR #1). Production runs 2.8.0 |
| **Next release** | 2.9.0: harness + test suite + backend (incl. whole rupees, migration v8) + UI foundation + Accounts |
| **Current epic** | **E1 Harness**: v1.2.0 published to `main` (2026-12-29). Next epic: **E2 Test suite**, starting with its check-in and the spikes in `docs/testing-stack.md` |
| **Waiting on you** | Open a **new** session and check the wiring (E1-5, see `docs/harness/how-to-use.md`); then say "start the test phase" and answer its check-in |
| **Next build starts** | When the build gate in section 5 is met **and you say so** |

---

## 2. Epics and items

### E0 - Close 2.8.0 (direct to `main`, no tag) - DONE
Baseline recorded (`docs/audit/baseline-results.md`), docs say v7 frozen / next migration v8, tracker created, `docs/erp.db` confirmed test data, pushed to `main` (`5c1c4f3`, `20819ce`), no tag.

### E1 - AI harness (branch `feat/harness-v1`; plan: build, review, you review, publish)
| ID | Item | Status | Notes |
|---|---|---|---|
| E1-1 | Build harness v1.0.0: 11 skills, 1 reviewer agent, 4 hooks, templates, `check-harness`, guide | Done | commit `8e2a020` |
| E1-2 | Independent review: senior developer + product manager (fresh contexts, own web research) | Done | `docs/harness/reviews/review-1-dev.md`, `review-1-pm.md`; both CONDITIONAL, both kept the design |
| E1-3 | Triage every finding and fix -> v1.1.0 | Done | `docs/harness/reviews/triage-1.md` (accepted / partly / deferred / rejected with reasons) |
| E1-4 | Confirming review pass on the fixes | Done (v1.1.1) | `docs/harness/reviews/review-2-verify.md` (first real run of the `ags-reviewer` agent) |
| E1-5 | Hook wiring check in a new session (message `[AGS harness 1.2.0]` appears; `/permissions` lists the tag/push rules) | Backlog | needs a fresh session after publish |
| E1-6 | **Your review**: README, then every agent, skill and hook; tell me the gaps | Done: you approved publishing as is (2026-12-29); gaps from real use go to `.delivery/skill-feedback.md` | |
| E1-7 | Publish: merge `feat/harness-v1` into `main`, push (no tag) | Done 2026-12-29 (fast-forward, no tag) | your word: "publish v1.2.0" |
| E1-8 | Deferred to 1.2: Stop hook, approval log, living-spec archive (OpenSpec style), docs de-duplication, web-fetch rules | Parked | see triage |
| E1-9 | Skill-writing guide + `ags-write-skill` + audit of the 12 harness skills (v1.2.0) | Done, awaiting reviews | `docs/harness/skill-writing-guide.md`, `docs/harness/reviews/skill-audit-1.md` |
| E1-10 | Craft packs: `ags-code-craft`, `ags-backend-craft`, `ags-integration-craft`, `ags-test-craft`, extended `ags-ui-craft` (minimal code is a measured rule, with a coverage gate) | Done, awaiting reviews | `.claude/skills/ags-*-craft/` |
| E1-11 | Independent reviews of v1.2.0: senior developer + product manager, triage, confirming pass | Done: both reviews and the confirming pass (CONDITIONAL, 0 blockers, 2 majors fixed) | `docs/harness/reviews/review-3-dev.md`, `review-3-pm.md`, `triage-3.md` |
| E1-12 | Size report (non-blank lines, files over 600, customer/supplier twin similarity, delta against a git ref) | Done in 1.2.0 as `.claude/skills/ags-code-craft/scripts/size-report.js` (bundled with the skill, so it is not application code); a baseline file in `docs/audit/` is created in the test-suite phase | `node .claude/skills/ags-code-craft/scripts/size-report.js --vs <ref>` |

### E2 - Test suite (through the harness; tester-led)
| ID | Item | Status |
|---|---|---|
| E2-1 | Matrix `docs/audit/test-matrix.md`; triage of the 45 test files (keep+move / merge / retire); rename by feature | Backlog |
| E2-0 | **Test stack decided (D-4):** `node --test` for rules and handlers (after E2-3); Vitest + Testing Library for React pages; Playwright (`_electron`) to replace the home-made window scripts, with axe accessibility checks; Stryker only on money/ledger code; packaged smoke kept. **Spike first** (each is unverified for Electron 45 / Vite 8 / React 19): Playwright launching the app, Vitest on one real page, Stryker on `shared/invoiceTotals.js` | Backlog; verify before committing, switch if something better fits |
| E2-2 | Shared helpers; harden flaky window suites; speed up `qs-to-invoice` (331 s); `npm run verify`; `c8` coverage; Playwright spike; e2e flows; break each safety rule once | Backlog |
| E2-3 | **First slice of the test phase: decouple `db.js` from Electron** (open the DB by path instead of `require('electron').app.getPath` at load) so handler/DB tests run under plain `node --test` with built-in coverage (better-sqlite3 13 is Node-API and loads in plain Node; verified 2026-12-29). `db.js` is startup code: protect with the startup guard tests | Backlog | from review-3-dev F5 |
| E2-4 | **Component-test harness for React pages** (no jsdom/Testing Library/Vitest today): without it a page shrink is blocked. Candidates: Vitest + Testing Library + jsdom (new install, owner approval) or Playwright (pre-approved if the spike works) | Backlog | review-3-dev F7; owner decision needed |
| E2-5 | Coverage: measure the baseline first (unit suite now, handlers after E2-3), then the owner sets ONE floor; per-area targets only after numbers exist | Backlog | review-3-pm P9 |
| E2-6 | Convert the regex-over-source safety tests (`ipcParity`, `ledgerIdentityGuard`, `invoiceStatus`, `wholeRupeeGate`) to behaviour tests once E2-3 exists | Backlog | review-3-dev F16 |

### E3 - Backend (through the harness; first change = whole rupees everywhere)
| ID | Item | Source | Status |
|---|---|---|---|
| E3-1 | **Whole rupees everywhere** (decision D-3: supplier = customer): `shared/ledgerAmount.js`, backend validation for ledgers/payments/advances/charges, inline error in `WholeNumberInput`, plain amount boxes switched; a decimal is refused with a message, never rounded | A-08, D4, E-07 | Backlog |
| E3-2 | `ipc/` folder + thin `ipcHandlers.js` + `ipc/common.js`; repoint 3 source-text tests | F-02 | Backlog |
| E3-3 | Transactions around payment/ledger writes + status recalculation; `maalCreate` number burn | A-19 | Backlog |
| E3-4 | 4 missing indexes; `main.cjs` bug fixes | C-04, B-07 | Backlog |
| E3-8 | **Real backups**: a failed pre-migration backup stops the migration and the copy is verified; scheduled, rotated `db.backup()` into a folder the owner can see; a restore step in the user guide | review-3-dev F8 / Missing 3 | Backlog (highest business risk) |
| E3-9 | File logging (rotating log in `userData/logs`), `uncaughtException`/`unhandledRejection` and `render-process-gone` handlers | review-3-dev Missing 4 | Backlog |
| E3-10 | `fix`: call `app.setAppUserModelId(<appId>)` so Windows reminder toasts show in the installed build (needs an installer test) | review-3-dev F9 | Parked: you will test the toast by hand and say if it fails (2026-12-29) |
| E3-11 | Electron hardening: `will-navigate` + `setWindowOpenHandler` deny, a CSP `<meta>`, explicit `sandbox: true`, sender check by URL, then fuses; verify with `smoke:packaged` | review-3-dev F2, F10 | Backlog |
| E3-12 | Lint for the minimal-code rules (`max-lines` warn at 600, `complexity`, react-hooks v7 rules) and, with owner approval, `jscpd`/`knip` as read-only reports | review-3-dev Missing 6 | Backlog |
| E3-5 | Response envelope + `src/api/client.js` | E-01, E-13 | Backlog |
| E3-6 | Migration v8 `created_at` / `updated_at` | T1 | Backlog |
| E3-7 | Per-domain modules, party factory, orders factory, one transliteration module, validation, `main/` split | F-01, A-08 | Backlog |

### E4-E10 - UI in logical clusters (each runs the full loop; look approved at G2)
| Epic | Cluster | To-Do items in the same change | Status |
|---|---|---|---|
| E4 | **C0 UI foundation**: tokens file + ratchet, `DataGrid`, `useListPage`, `Dialog` and starter primitives | G-01 start, G-07, G-03 start | Backlog |
| E5 | **C1 Accounts** (customer + supplier lists, forms, ledger entry forms, detail/ledger; **Jama \| Maal layout FROZEN**) | N8, F6, D6, E-19, A-21, A-13, F5, E-07, A-16, E-14, E-18, G-11, E-13, S1, A-04, E-20 | Backlog |
| E6 | **C2 Orders** (customer + supplier; builds PartyPicker + LineItemForm; migration v9 `linked_order_id` both sides) | F4, A-12, A-14, A-05, A-15, E-23, D6 | Backlog |
| E7 | **C3 Sales documents** (Quick Sales + Invoice + convert; PDF kit) then **Send on WhatsApp** (`docs/whatsapp-send-implementation.md`) | N9, N11, A-18 hardening, F7, A-24, A-11, A-28, E-24, E-01, G-06, E-21, D6, F11 | Backlog |
| E8 | **C4 Catalog** (Price List + product form) | E-08, A-22/23/25/26/27, G-10, D-01 | Backlog |
| E9 | **C5 Notifications & reminders** | N3, A-09, E-15, A-29, F3 | Backlog |
| E10 | **C6 App shell** (Layout, dialogs sweep, `main.cjs`, backups) | N2, G-03, G-04/05/06/08, E-16, B-02/04/05/07, N12 picks | Backlog |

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
| 2026-12-28 | WhatsApp send (F11) is built right after the Invoice work inside cluster C3 Sales documents (tracker E7, release 2.10.0). Created/updated-at (T1) is backend item E3-6 (migration v8). N8 goes into 2.9.0 with C1 Accounts (T2 decided) | You + me |
| 2026-12-28 | **D-3 decided:** supplier ledger amounts are whole rupees like customers; a decimal shows an error everywhere (backend + every amount box), nothing is silently rounded or dropped | You |
| 2026-12-28 | Order of work: close 2.8.0 -> build the AI harness -> you review and publish it -> test suite -> backend -> UI in logical clusters; every change goes through the harness; before every phase I ask you for inputs | You |
| 2026-12-28 | Harness design: one main agent + skills, ONE separate reviewer agent (twice per change); independent review of the harness itself by a developer and a product manager before you see it | You + me (researched) |
| 2026-12-29 | **D-4: keep all five craft packs, the skill-writing guide and `ags-write-skill`** (they load only when needed); each pack is judged by the first real change (which packs were loaded, whether skipped) | You |
| 2026-12-29 | **D-5: test stack = the recommended layered setup** (see E2-0); verify during implementation whether something better fits, otherwise keep it | You |
| 2026-12-29 | **D-6: list-page tables** use a shared hand-written `DataTable` first; TanStack Table only if it proves better at implementation time (read and pin the version first) | You |
| 2026-12-29 | **D-7:** `.claude/CLAUDE.md` and `docs/testing.md` corrected (Electron/native-module statement, 204 unit tests); the Windows reminder toast is tested by hand by the owner | You |
| 2026-12-28 | Test suite is one stable project suite organised by feature; the tester decides reuse / edit / create; existing e2e tests are valued and kept | You |
| 2026-12-28 | v1.1.0: review #1 moved before your G2; lanes added (trivial/small/standard/risky, hotfix, refactor, release); G0 folded into G1 inside a cluster (you still get the check-in at the start of every phase/cluster) | Triage of the two reviews |

---

## 5. Release board and build gate

| Release | Contents | Migration | State |
|---|---|---|---|
| **2.8.0** | Quick-sale customer details, Convert to Invoice (ad-hoc lines), migrations v1–v6 removed, dependency upgrade, Price List tick-box | v7 | **Released** |
| **2.9.0** | Harness + test suite + backend (whole rupees, v8) + C0 UI foundation + C1 Accounts | v8 | Planned |
| **2.10.0** | C2 Orders + C3 Sales documents (incl. Send on WhatsApp) | v9 | Planned |
| **2.11.0** | C4 Catalog + C5 Notifications + C6 App shell | — | Planned |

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
