# Triage of the two independent reviews of v1.2.0 (2026-12-29)

Reviews: [review-3-dev.md](review-3-dev.md) (senior developer, CONDITIONAL, F1-F19) and [review-3-pm.md](review-3-pm.md) (product manager, CONDITIONAL, P1-P12). Both were read in full. Before accepting the biggest technical claims I re-ran them: `better-sqlite3` in plain Node (loads, SQLite 3.54.1), `grep` for `printToPDF`/`print(` (none), the `db.js` backup lines (a `copyFileSync` that only warns), the `formatMoney` exports (no such function), handler counts (I accepted "77 + 4" from a grep that matched a comment: wrong, see F14), `setAppUserModelId`/`setWindowOpenHandler`/CSP (absent), `npx eslint .` (21 errors, all in harness files). All confirmed.

Legend: **accepted** (fixed in 1.2.0) · **partly** · **queued** (needs an app or test-suite change, in the tracker) · **owner** (a decision only the owner can make) · **rejected** (with the reason).

## Senior developer
| # | Sev | Decision | What was done |
|---|---|---|---|
| F1 sandboxed preload cannot share the channel list | major | accepted | `ipc-contract.md` rewritten: literal allow-list stays in `preload.js`, `ipcParity` is the single-list guard, esbuild bundling is an option, explicit `sandbox: true`, never `sandbox: false` |
| F2 sender check breaks tests; weak on `file://` | major | accepted | guarded `ipcMain` passed only by `main.cjs`; compare `senderFrame.url` or move to an `app://` protocol; registry still calls `ipcMain.handle`; test refusal and fake path. App change queued (E3-11) |
| F3 blanket `db.transaction` unsafe | major | accepted | opt-in `tx` per entry, synchronous only; async handlers fetch first; `{error}` does not roll back |
| F4 schemas must reproduce coercion | major | accepted | characterization tests include the loosest inputs; "coerce, then check" with small hand-written validators, no new dependency |
| F5 "better-sqlite3 loads only in Electron" is false | major | accepted | corrected in `commands.md`, `gotchas.md`, `ags-test-craft` rule 3, `levels-and-overlap.md`, coverage reference; the real cause is `db.js`; **E2-3** queued as the first slice of the test phase. **Note for the owner:** `.claude/CLAUDE.md` and `docs/testing.md` still say the integration tests need Electron because of the native module; I did not edit them (your files) |
| F6 PDF pack documents APIs the app does not use | major | accepted | `pdf-print-notifications.md` rewritten around jsPDF + `PDFtoPrinter.exe` and the embedded Devanagari font |
| F7 no way to pin React code | major | accepted | the shrink protocol and rule 10 now say a React page shrink is **blocked** until a component test harness exists; **E2-4** queued (owner decision on the tool) |
| F8 backup is not "already the pattern" | major | accepted | sentence corrected; rule "a failed pre-migration backup stops the migration" in the backend checklist; **E3-8** queued (verified, scheduled backups) |
| F9 AppUserModelID | minor/major | accepted | rule in the notification reference; **E3-10** queued for the owner |
| F10 hardening is not true today | minor | accepted | integration rule 5 says so; **E3-11** queued |
| F11 Stryker claim outdated | minor | accepted | tap-runner described (coarse); verify before promising |
| F12 arXiv claims unsupported | minor | accepted | citations reduced to what the abstract states; the rest marked practitioner reports |
| F13 native `<dialog>` missed | major (minimal goal) | accepted | made the default in `dialogs-and-focus.md`, with a required spike against the existing window suites |
| F14 repo facts drifted | minor | accepted | counts corrected (76 + 4 = 80 channels, equal to the allow-list, `auth:login` inside it; **the review's "77 + 4" and "auth:login outside" were themselves wrong** - a grep matched a comment line - and were corrected by the confirming review), `formatMoney` helper names, modal count restated (27 overlay blocks; "53" was usages), test timings dropped, PROD facts cited as rehearsal results; counts now point at `code-map.md` and the size script |
| F15 harness broke `npm run lint` | minor | accepted | 21 errors fixed (`catch {`, one `eslint-disable-next-line`); hook tests 48/48, lint 0 errors |
| F16 contradictions in code-craft | minor | accepted | rule of three vs existing twins resolved; mutation pass for money; unlock path for locked tests (tester hat + `decisions.md`); list of regex tests to convert (**E2-6**) |
| F17 cargo rules | minor | accepted | `.immediate` note, WAL on a roaming profile, `SQLITE_DQS=0` |
| F18 format issues | minor | partly | "Sources" paragraphs removed from SKILL.md bodies (pointer to `research.md`), dated numbers moved out, "80 handlers" removed from a description, money rules pointed at `invariants.md`; unverified claims in the guide marked unverified. Not done: moving every repeated sentence between packs |
| F19 React 19 details | minor | accepted | `useEffectEvent`, hooks v7 rules, pending-state convention, legacy-paise display note, `@theme` tokens |
| Missing 1-6 (ranked) | - | queued | E2-3, E2-4, E3-8, E3-9, E3-10, E3-12 in the tracker |
| Missing 7-10, 11-13 | - | queued / rejected | hardening queued (E3-11); JSDoc `@ts-check`, dependency policy, axe checks: noted for the first cluster G0; signing and auto-update **rejected for now** (reviewer agrees: one shop) |

## Product manager
| # | Sev | Decision | What was done |
|---|---|---|---|
| P1 measurable parts are prose | major | accepted | slice-report and handoff templates carry size/reuse/coverage rows; `harness:check` fails a refactor slice report without them (negative and positive case proven); size script built (E1-12 done, bundled in the skill) |
| P2 more guidance before one real change | major | **owner** | not cut unilaterally (you asked for these packs). Mitigations: `ags-close` records which packs were loaded and whether the reviewer skipped any; the README honest limits say they are unproven until the first real change; the with/without run is done on the first real shrink. **Your call:** publish 1.2.0 now, or after the first change |
| P3 commit policy contradiction | major | accepted | a refactor asks once at G1: "may I commit locally per slice, never push?"; without a yes, one commit is proposed at G4; stated in `ags-deliver`, `ags-build`, the code-craft rule and the protocol |
| P4 "minimal" not pass/fail | major | accepted | four countable proxies + a reviewer-stated readability remark with one example; `ags-review` re-derives them |
| P5 owner docs stale / invisible effect | major | accepted | version strings fixed and now checked by `harness:check`; "What changes for you in 1.2" in the README; plain-language glossary; handoff template has a plain size/tests block |
| P6 contradictions and duplication | major | partly | rule of three exception; difference-as-code-path rule; money/ledger text now points at `invariants.md`; dated table moved to a re-measurable report. Not done: `.claude/CLAUDE.md` trimming (your file) |
| P7 attention cost | minor | accepted | reviewer applies only the boxes the change touches and says which it skipped; packs loaded are recorded at close |
| P8 process weight (`ags-write-skill`, 17 KB guide) | minor | **owner** | you asked for the guide and the skill, so both stay; the reviewer suggests cutting the guide to ~4 KB and folding the skill into `ags-improve`. **Your call** |
| P9 coverage target without a baseline | minor | accepted | "measure first, then set one floor, per-area targets later" in the test pack and tracker E2-5 |
| P10 evidence labelling | minor | accepted | medium-confidence tags and softened citations (see F12) |
| P11 mechanical checks | minor | partly | three added (version strings, refactor report rows, size script); twin-file and hex-literal checks left to the lint item E3-12 |
| P12 TanStack wording | minor | accepted | aligned with the decision log; default is a shared `DataTable` first |
| Cut/postpone list | - | **owner** | merging small reference files and postponing `ags-integration-craft` are left for after the first real change; not done |

## Owner decisions still open (from both reviews)
1. Publish v1.2.0 now, or after the first real change (P2).
2. Keep `ags-write-skill` and the full guide, or cut (P8).
3. Component-test tool for React pages: Vitest + Testing Library + jsdom (new install) or Playwright (E2-4).
4. Clean-up order: the packs suggest backend helpers first; the tracker E3-2 starts with the `ipc/` folder.
5. `.claude/CLAUDE.md` and `docs/testing.md` still contain the "integration tests need Electron because of the native module" statement and the old `~140` unit-test count (204 today); these are your files, so I did not change them.

## Confirming pass (review-4-verify.md, 2026-12-29): CONDITIONAL, 0 blocker, 2 major, 8 minor
Every accepted row above was confirmed in the files except F14, which carried a new error. What the pass found and what was done:
| # | Finding | Done |
|---|---|---|
| 1 major | `ipc-contract.md` said 77 + 4 = 81 handlers and `auth:login` outside the allow-list; false (a grep matched a comment line; real count 76 + 4 = 80 = allow-list size, `auth:login` is in it). The same error was in the changelog and in this triage, and the dev review's original claim was also wrong | corrected everywhere; the counting method (count lines that start with `ipcMain.handle(`) is written next to the number |
| 2 major | the reviewer cannot run `size-report.js` (its Bash allow-list refuses it) | the conductor runs it in `ags-verify` and pastes the output into `verify-report.md`; the reviewer re-derives with `git diff --shortstat` and `wc -l`. No hook edit |
| 3 | unlocking locked tests: "a line in `decisions.md`" is not what the hook does | now: move the stage back to `test-planned` (the hook asks the owner), record the reason |
| 4 | "20 integration scripts" use the fake `ipcMain` | 13 load `ipcHandlers.js`: corrected |
| 5 | the refactor-rows check was a substring test; the empty template passed | now requires a filled value cell; four cases proven (see `mutation-log-1.md` round 4) |
| 6 | size script counted a rename as 0 lines before and depended on the current folder | uses `--name-status -M` and `git rev-parse --show-toplevel`; run from `src/` as a check |
| 7 | `reviews/README.md` did not list the new files | listed |
| 8 | stale labels (native module ABI, Stop hook "planned for 1.2", `ags-analyze` without the refactor G1 questions) | fixed |
| 9 | "verified" for better-sqlite3 in plain Node could not be re-run by the reviewer | kept: it was run by review-3-dev and by me (Node 26, SQLite 3.54.1); a reviewer without a Node/ABI match may see a different result |
| 10 | pre-existing wording required G2 for every lane | Definition of Ready and `process.md` now say G2 for standard and risky, G1 only for small and refactor (what the hook checks) |
