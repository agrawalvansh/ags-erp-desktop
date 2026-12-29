status: complete

# Verify review: AGS harness 1.2.0 (commits 5365746 -> b55f613)

**Verdict: conditional.** Nearly all accepted triage rows are really fixed in the files. Two real problems remain: a false fact in the rewritten `ipc-contract.md` (copied into the changelog and triage-3), and a reviewer step the hooks make impossible to run. Neither blocks publishing 1.2.0 once fixed; both are small text/hook edits.

Counts: blocker 0, major 2, minor 8. Confidence: high on findings 1-3 and 10 (I ran or opened the evidence), medium on 4-9.

Commands I ran (read-only): `npm run test:harness` -> 48 tests, 48 pass, 0 fail. `npm run harness:check` -> "65 ok, 0 failed" (includes the new version-string check, the frozen-migration check and the markdown-link check). `npm run lint` (= `eslint .`) -> "29 problems (0 errors, 29 warnings)"; the warnings are the known react-hooks ones in `src/`. `node --test tests/unit/ipcParity.test.js` -> 4 pass. The diff of the hook files (`git diff 5365746..b55f613 -- .claude/hooks`) is only `catch (e) {` -> `catch {` (where `e` was unused) plus one `// eslint-disable-next-line no-control-regex` placed between `if (...) src = ...;` and `else src = ...;` in `lib/common.js` (valid JS, no behaviour change). With 48/48 hook tests green, no behaviour change is visible.

## Findings

### 1. [major] The new channel counts in `ipc-contract.md` are wrong: `auth:login` is inside the allow-list, and there are 76 + 4 handlers, not 77 + 4
- Evidence: `ipc-contract.md:8` says "`auth:login` is exposed by its own shorthand outside the set" and "77 ... plus 4 (81 in all)". But `preload.js:114` lists `'auth:login',` inside the `ALLOWED_CHANNELS` Set (the Set closes at `preload.js:121`); `exposed.login` (line 146) is an extra shorthand, not an alternative to the set. `grep -n "ipcMain.handle" ipcHandlers.js` matches 77 lines, but line 2 is a comment ("Registers ipcMain handlers that mirror the old Express REST API."); real registrations are 76 (`grep -c "^  ipcMain.handle('"` = 76, and `ipcHandlers.js:1855` registers `auth:login`). 76 + 4 (`main.cjs:435,455,478,497`) = 80 = the size of the allow-list (80 quoted names in `preload.js:1-121`). `tests/unit/ipcParity.test.js` passes 4/4 when I ran it, including "every allowed channel has a registered handler" and "every registered handler is reachable (allowed)" (it reads both source files; I did not open whether it counts the `main.cjs` handlers, so the 80 total is my own count).
- The same wrong fact is repeated in `docs/harness/changelog.md:12` ("77 + 4, allow-list 80") and `docs/harness/reviews/triage-3.md:3,23` (triage says it re-ran the count and "confirmed" it; it counted the comment line, and it accepted the review's `auth:login` claim without opening `preload.js`). The claim originated in review-3-dev F14; the fix copied it.
- Why it matters: this pass existed to remove wrong repo facts. The text also implies "a channel can be exposed without being registered", which the parity test rules out.
- Fix: write "80 channels: 76 in `ipcHandlers.js` + 4 in `main.cjs`, all on the allow-list (`ipcParity` checks both directions); `auth:login` is on the list and also has a shorthand". Correct changelog.md:12 and triage-3 F14.

### 2. [major] The reviewer is told to run the size script, and the reviewer's hook refuses it
- Evidence: `.claude/skills/ags-review/SKILL.md:26` (Part B) and `ags-code-craft/SKILL.md:34` require the reviewer to re-derive the proxies with `node .claude/skills/ags-code-craft/scripts/size-report.js`; `docs/harness/README.md:15` sells it as how a "this is smaller" claim "can be checked". `.claude/hooks/guard-bash.js:153` allows the reviewer only `node --test`, `scripts/check-harness.js` and `freeze.js check`. I tried the script as the reviewer and got: "Blocked: the reviewer is read-only. Not allowed: node may run only --test, scripts/check-harness.js or freeze.js check." The script itself only calls `git ls-files`, `git show`, `git diff` and reads files, so allowing it is safe, but it is not allowed. `grep size-report .claude/hooks` finds nothing (no hook rule, no test).
- Effect: the independent re-derivation of the minimal-code proxies in every refactor review is impossible as written; the reviewer would rely on the conductor's pasted numbers, which is what P4 wanted to avoid. Also, "does the script run" is unanswered by this review (see "What I did not check").
- Fix (owner decision; hook files ask the owner): add the exact path `.claude/skills/ags-code-craft/scripts/size-report.js` to the reviewer allow-list in `guard-bash.js:153` with a pass and a refuse case in `hooks.test.js`. Or change the two skills to say the reviewer uses `git diff --shortstat` plus `grep -c -v '^\s*$'` per file, and the conductor pastes the script's output as an artifact.

### 3. [minor] `ipc-contract.md:30` describes the test unlock path inaccurately
- Evidence: it says the tester hat "unlocks them with a line in `decisions.md` and edits them as an explicit EDIT in the same slice". `grep -n decisions guard-protected-files.js` shows `decisions.md` is read only for the gate approval (`:169`) and mentioned in an ask text (`:65`). There is no unlock branch: a locked test is read-only from `design-reviewed` on (`guard-protected-files.js:154-155`), `locked-tests.txt` can be written only in stages designed/test-planned (`:137`), and moving the stage back to `test-planned` raises an owner prompt (`:64-65`). "In the same slice" (stage `building`) is therefore impossible for a test listed in `locked-tests.txt`. (`ags-deliver/SKILL.md:61` has the same short wording.)
- Fix: say "list the structure-coupled regex tests as EDIT (not locked) in the test plan before review #1; to change a locked one later, move the change back to `test-planned` (the owner is asked) and record why in `decisions.md`".

### 4. [minor] Unsupported count in `ipc-contract.md:15`
- "the 20 integration scripts call handlers on a fake `ipcMain`": `tests/integration/` holds 20 files in total; 13 of them mention `ipcHandlers`. The pattern `handlers[ch]({}, payload)` is in the ones I opened (`a01-invoice-totals.cjs:84`, `chg005...:24`, `chg011...:17`). Behaviour claim right, number not. Fix: drop the number.

### 5. [minor] The new `harness:check` refactor-report check is weaker than the triage says, and untested
- Evidence: `scripts/check-harness.js:157-163` only tests `t.includes('Lines before' | 'Reuse search' | 'Coverage')`. The unfilled `slice-report.md` template contains all three strings, so an untouched copy passes: row presence is enforced, content is not. It runs only for `kind: refactor` at stage `built` or later. I grepped the whole `.claude/hooks/tests/` directory (only `hooks.test.js`, no match for "Lines before", slice-report or the new check; lines 187-192 test the approval lanes only) and `docs/harness/reviews/mutation-log-1.md` (no match): the triage's "negative and positive case proven" has no artifact in the repo.
- Fix: require a non-empty cell (regex on the table row) and add one pass and one fail fixture to the harness tests; or say "row presence only" in `ags-deliver` and the changelog.

### 6. [minor] `size-report.js`: read-only confirmed; edge bugs found by reading only (I could not run it)
- (a) `--vs` mixes root-relative names from `git diff --name-only` with cwd-relative file reads, so from a subfolder the numbers would be wrong (unverified, from reading); `git ls-files` output is also cwd-relative. (b) In `--vs`, a renamed or moved file gets `old = 0` (`git show ref:newname` fails, catch sets 0, line 66), which inflates "after - before" for exactly the move-heavy refactors the script serves. (c) `isApp` excludes `tests/` and `docs/` but includes `scripts/` and root `*.cjs`; fine, but say so. No write call exists in the file. The five non-blank counts quoted in `duplication-in-this-app.md` (Invoice.jsx 2141, AddCustomerOrder 760, AddSupplierOrder 757, BuyerAccountDetail 957, SupplierAccountDetail 976) match my own `grep -c '^\s*\S'` counts. The twin percentages (93/80/76/77/71%) I could not reproduce.
- Fix: `process.chdir` to `git rev-parse --show-toplevel`; use `git diff --name-status -M` for `--vs`.

### 7. [minor] `docs/harness/reviews/README.md` index is stale
- It lists only review-1, triage-1, dry-run-1 and review-2-verify. `review-3-dev.md`, `review-3-pm.md`, `triage-3.md`, `skill-audit-1.md` and `mutation-log-1.md` exist in the folder but are not listed. `harness:check` verifies that links resolve, not that new files are indexed.

### 8. [minor] Leftover stale labels
- `ags-erp-knowledge/SKILL.md:14` still labels `gotchas.md` as "native module ABI", which that file now says is not the cause. `duplication-in-this-app.md:5` calls `code-map.md` "the one place that holds counts", but `code-map.md:8` says only "~80 channels"; exact counts are in `ipc-contract.md`. `docs/harness/hooks.md:43` still says a Stop hook is "planned for 1.2", but 1.2.0 shipped without one. `ags-analyze/SKILL.md:24` (refactor spec) never mentions the two G1 questions (size target, local commits); they live only in `ags-deliver/SKILL.md:43` and the README. `.claude/CLAUDE.md` and `docs/testing.md` still say integration tests need Electron because of the native module: triage-3 flags that honestly as an owner file.

### 9. [minor] Honest-label check on new text
- Fine: `pdf-print-notifications.md` marks the AppUserModelID effect "medium confidence: needs an installer test" and has a "Not verified" section; the sender-check rule is labelled "judgement, not run in a window"; Stryker and arXiv text is softened as described. `Notification.handleActivation` and `setAppUserModelId` exist in `electron.d.ts:11274` and `:1829`.
- Over-labelled: "verified 2026-12-29" for `better-sqlite3` loading in plain Node (`commands.md`, `gotchas.md`, coverage reference). The package evidence supports it (`node_modules/better-sqlite3/package.json`: depends on `node-addon-api`, ships `prebuilds/win32-x64.node`; `db.js:8-12` calls `require('electron').app.getPath('userData')` at load), but I could not run it (reviewer `node` is restricted), so for me it is "plausible and consistent", not "verified". "Only 14 `db.transaction` uses" is true of `ipcHandlers.js`; `main.cjs` has 4 more and `db.js` 1 (say "in `ipcHandlers.js`").

### 10. [minor] G2 wording contradicts the lane rules (pre-existing text, not fixed by 1.2.0; you asked about "G2")
- The hook requires only a G1 row for `small` and `refactor` (`common.js` `approvalMissing`; `hooks.test.js:187` tests it; `.delivery/templates/decisions.md:4` says "G1 approved for small / refactor"; `ags-deliver/SKILL.md:43` says the refactor lane has "gates G1 and G4 only", no demo). But `ags-deliver/SKILL.md:44` (Definition of Ready, no lane exception) requires "design + demo approved (G2)", `:49` says hooks refuse code edits until the G2 line exists, `docs/harness/README.md:35` says code can be edited "after G2 is recorded", and `docs/harness/process.md:50` repeats the Definition of Ready. A refactor conductor reading the Definition of Ready will wait for a G2 that the lane says does not exist.
- Fix: in those four places add "(G1 for small and refactor; G2 for standard and risky)". The commit-policy wording itself (asked at G1 for a refactor; G4 otherwise) is consistent across `ags-deliver:43,51`, `ags-build:24`, `ags-close:19`, `ags-code-craft` rule 8, `shrink-protocol.md:20` and README:13.

## Triage rows: confirmed or not fixed

| Row | Result | One line of evidence |
|---|---|---|
| F1 sandbox/preload channel list | confirmed | `ipc-contract.md:16,22` (literal list stays, `ipcParity`, never `sandbox:false`) |
| F2 sender check | confirmed (see 3, 4) | `ipc-contract.md:15`; `wrap` strips the event (`ipcHandlers.js:35-37`), consistent with a guard in the `ipcMain` passed by `main.cjs` |
| F3 transactions | confirmed | `ipc-contract.md:21`; `ipcHandlers.js:248,284,1812,1824` are the 4 async handlers; `ags-backend-craft/SKILL.md` rule 4 |
| F4 schemas | confirmed | `ipc-contract.md:20`; `validateOrderMoney` coerces with `Number()` and accepts an empty rate (`ipcHandlers.js:20-21`) |
| F5 "only in Electron" false | confirmed (label: plausible, see 9) | `commands.md`, `gotchas.md:5`, `ags-test-craft/SKILL.md` rule 3, `levels-and-overlap.md`, coverage ref; tracker E2-3 present; `ags-erp-knowledge/SKILL.md:14` still stale (finding 8) |
| F6 PDF pack | confirmed | `main.cjs:497-533` (`print:pdf`, temp dir, `printWithPdfToPrinter`), `shared/printPdf.js:1-8`; no `printToPDF`/`webContents.print` call in repo; the generate*PDF files and `NotoSansDevanagari.js` exist |
| F7 React pages cannot be pinned | confirmed | `ags-code-craft/SKILL.md` rule 10, `shrink-protocol.md` prerequisite 1, tracker E2-4 |
| F8 backup | confirmed | `db.js:458-464` (`copyFileSync`, failure only `console.warn`, migration continues) matches the new text |
| F9 AppUserModelID | confirmed | no `setAppUserModelId` in `main.cjs`; tracker E3-10 |
| F10 hardening not true today | confirmed | no `will-navigate`/`setWindowOpenHandler` in `main.cjs`; `index.html` has no CSP; `ags-integration-craft/SKILL.md` rule 5 says so |
| F11 Stryker | confirmed | `coverage-and-break-it-once.md` Stryker section |
| F12 arXiv | confirmed | `research.md` row, `shrink-protocol.md` "Pitfalls" |
| F13 native `<dialog>` | confirmed | `dialogs-and-focus.md` new section, with the spike requirement |
| F14 repo facts | **not fully fixed: new false facts** | finding 1; the 27 overlay blocks (grep: 27 in 20 files), the `formatMoney` helper names and the five line counts are correct |
| F15 lint | confirmed | `npm run lint`: 0 errors, 29 warnings; `test:harness` 48/48 |
| F16 contradictions | confirmed with caveat | rule 5 and rule 7 text OK; unlock path inaccurate (finding 3); E2-6 lists 4 regex tests and all 4 exist |
| F17 cargo rules | confirmed | `sqlite-correctness.md` (`.immediate`, WAL on a roaming profile, `SQLITE_DQS=0`) |
| F18 format (partly) | confirmed as "partly" | the four pack SKILL.md files end with the pointer to `research.md`; "80 near-identical handlers" removed from the description |
| F19 React 19 | confirmed | `react-state.md` (`useEffectEvent`, pending convention), `ags-ui-craft/SKILL.md` (`@theme`), `ledger-and-money.md` (paise note) |
| P1 measurable parts | confirmed (weak enforcement, finding 5) | templates carry rows; check at `check-harness.js:157-163`; size script exists |
| P3 commit policy | confirmed | see finding 10 last sentence |
| P4 minimal as pass/fail | confirmed on paper | four proxies in `ags-code-craft` rule 9 and `ags-review/SKILL.md:26`; the reviewer cannot run the script (finding 2) |
| P5 owner docs / versions | confirmed | README "What changes for you in 1.2" and glossary bullet; handoff template block; `harness:check` "version strings in docs/harness match HARNESS.md" passes |
| P6 contradictions (partly) | confirmed as "partly" | `backend-craft` rules 5-7 and `ledger-and-money.md` point to `invariants.md`; finding 10 is a remaining contradiction |
| P7 attention cost | confirmed | `ags-review:26` "apply only the boxes the change touches"; `ags-close:13` records packs loaded |
| P9 coverage | confirmed | `ags-test-craft` rule 8, tracker E2-5 |
| P10 evidence labelling | confirmed | medium/medium-low tags in `research.md` and the packs |
| P11 mechanical checks (partly) | confirmed as "partly" | version strings and refactor rows added; size script added |
| P12 TanStack | confirmed | `tables-and-grids.md`: default shared `DataTable` first |
| P2, P8, cut list | owner decisions, not checked as fixes | open in triage-3 |
| Missing items | confirmed | tracker has E2-3..E2-6 and E3-8..E3-12 |

## New problems from the fixes
Findings 1 (copied wrong fact), 2 (new script not runnable by its intended user), 5 (weak, untested check), 6 (script edge cases). The hook `catch {` edits introduced nothing (tests and lint green).

## Unsupported claims
- "77 + 4 handlers; `auth:login` outside the allow-list" (false; finding 1), repeated as "re-ran and confirmed" in triage-3.
- "20 integration scripts" use a fake `ipcMain` (13 mention `ipcHandlers`).
- "negative and positive case proven" for the refactor-report check (no artifact in the repo).
- Twin-similarity percentages in `duplication-in-this-app.md` (not reproduced; script blocked for the reviewer).
- "verified 2026-12-29" for `better-sqlite3` in plain Node (consistent with the package; not run by me).

## What I did not check
Did not run `size-report.js` (hook refuses; the conductor should run `node .claude/skills/ags-code-craft/scripts/size-report.js --vs 5365746` from the repo root and paste the output, which also answers whether it runs), nor `better-sqlite3` in plain Node, nor the integration or window suites. Did not re-open every review-3 finding text, only the triage rows and the files they point to. Did not verify web sources (Electron sandbox and notification pages, Stryker, arXiv). Did not inspect `docs/harness/skills.md` or `roles-and-agents.md` beyond grep. Did not judge P2/P8 (owner decisions). Did not check the Windows toast behaviour or a real print.
