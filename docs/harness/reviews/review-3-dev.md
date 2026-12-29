status: complete

# Review 3 (senior developer) - harness v1.2.0 (commit 5365746)

Reviewer: independent, own web research (Electron security / sandbox / notifications / web-contents docs, better-sqlite3 api + compilation docs, SQLite ALTER TABLE, Stryker tap-runner, Claude Code skills + Anthropic best-practices pages, arXiv abstract) plus read-only runs in the repo. Commands run: `npm run harness:check` (64 ok, 0 failed), `npm run test:harness` (48/48), `npm test` (204/204, 8.8 s), `npx eslint .` (21 errors, 29 warnings), `node --test --experimental-test-coverage tests/unit`, a better-sqlite3 load check in plain Node and in Electron-as-Node. No file edited except this one; no database touched.

## Verdict: CONDITIONAL

The packs are well structured, honest about what is judgement, and most SQLite / better-sqlite3 / Electron facts I checked are correct. But four things would mislead an agent or harm the app if followed literally: (1) the handler-registry plan as written cannot be built the way it says and, built naively, changes behaviour and breaks the 20 integration scripts; (2) the testing/coverage plan rests on a false premise (DB tests "only run inside Electron"); (3) the PDF/print pack documents Electron APIs the app does not use; (4) there is no way to pin or measure the React code that makes up most of the shrink target. Fix F1-F7 before the packs are used on a real change; the rest can be patched as normal harness maintenance.

---

## Findings

### F1 - major - Registry plan: "generate the preload channel list and shorthand methods from the same list" cannot work in a sandboxed preload
- Evidence: `main.cjs:552-556` sets `contextIsolation: true, nodeIntegration: false` and no `sandbox` key, so the Electron >= 20 default (sandbox on) applies (Electron 45 in `package.json`). Electron sandbox doc: a sandboxed preload `require` "can only load the `electron` module", cannot load local files, "bundle it with ... webpack or Parcel" ([sandbox tutorial](https://www.electronjs.org/docs/latest/tutorial/sandbox)). `preload.js` today requires only `electron`. `references/ipc-contract.md:19` says the registry list generates `ALLOWED_CHANNELS` and the preload shorthands.
- Fix: say how. Options, simplest first: keep the allow-list literal in `preload.js` and let `ipcParity` (already strong: 4 tests, both directions) be the single-list guarantee; or bundle preload with esbuild (already a devDependency) from `shared/channels.js`, and add it to `build.files`; never `sandbox:false` to make `require` work. Also set `sandbox: true` explicitly in `webPreferences` so a future edit cannot silently drop it.
- Confidence: high.

### F2 - major - Registry plan: the sender check as described breaks every integration test and is weak for a `file://` app
- Evidence: all integration scripts register handlers on a fake `ipcMain` and call `h[c]({}, payload)` (e.g. `tests/integration/chg026-ledger-identity.cjs:19-20`: `require('./ipcHandlers.js')({ handle: (c, f) => { h[c] = f; } }, db)`; `call = (c,p) => h[c]({}, p)`). `ipc-contract.md` rule 3 says "refuse a null frame". Put inside the registry core, it refuses every test call (event `{}` has no `senderFrame`). Separately, the app loads `mainWindow.loadFile(dist/index.html)` (`main.cjs:568`): the frame origin of a `file://` page is just `file://`, so "compare with the app's own origin" proves only "some local file", not "our page" (Electron security item 17 uses `frame.origin`, written for https origins; [security](https://www.electronjs.org/docs/latest/tutorial/security)).
- Fix: put the sender check in a thin `guardedIpcMain` passed only by `main.cjs` (tests keep passing the fake), compare `senderFrame.url` with `pathToFileURL(dist/index.html)` (or move to a custom `app://` protocol via `protocol.handle`, which also enables a real CSP origin), and write the test for both the refusal and the fake-ipcMain path. State in the pack that the registry must still call `ipcMain.handle(channel, fn)` so the fake works.
- Confidence: high for the test break (file:line), medium for the origin value on `file://`.

### F3 - major - Registry plan: "handler inside `db.transaction` where it writes" is unsafe as a blanket rule
- Evidence: `wrap` is `async (event, ...args) => await fn(...)` (`ipcHandlers.js:34-42`); four handlers are `async` and await a network call (`products:create` line 248/270, `products:update` 284/311, `translate:*` 1812-1826). better-sqlite3 doc: "Transaction functions do not work with async functions" (the transaction commits at the first `await`) ([api.md](https://github.com/WiseLibs/better-sqlite3/blob/master/docs/api.md)). Also only 14 `db.transaction` uses exist today (none `.immediate`): wrapping every "write" handler centrally would add atomicity to handlers that are not atomic today (a behaviour change inside a "no behaviour change" refactor), and `{ error }` returns (not throws) do not roll back, so the "success|error" shape and rollback diverge.
- Fix: registry entries get an explicit `tx: true` flag (default off) used only for synchronous handlers, set per family after characterization; async handlers keep their fetch-first-then-write shape. Say so in `ipc-contract.md`.
- Confidence: high.

### F4 - major - Registry plan: "schema explicit per channel" must reproduce today's coercion or it rejects valid UI input
- Evidence: the money inputs are `type="text"` (forms pack itself recommends it), so the renderer sends numeric strings; `validateOrderMoney` coerces with `Number(q)` and accepts `''`/null for rates (`ipcHandlers.js:11-24`). A `z.number()`-style schema rejects `"12"`. The pack tells the agent to keep schemas explicit but not to pin today's accepted inputs first.
- Fix: add to `ipc-contract.md` and the shrink protocol: the characterization test for a channel includes the loosest accepted input forms (strings, empty, null, extra fields); the schema layer is "coerce then check", hand-written tiny validators in `shared/` (no new dependency) unless the owner approves one; a stricter rule is a separate behaviour change.
- Confidence: high.

### F5 - major - False premise: "better-sqlite3 loads only inside Electron" (drives the test, coverage and speed plan)
- Evidence: installed `better-sqlite3@13.2.0` is a Node-API addon (`node_modules/better-sqlite3/binding.gyp:21` `NAPI_VERSION=10`, engines node >= 22). I ran `new Database(':memory:')` and `select sqlite_version()` in plain Node 26.15.1 (3.54.1) **and** under `ELECTRON_RUN_AS_NODE=1 electron.exe` (Node 24.23): both work. Yet `ags-erp-knowledge/references/gotchas.md:5` and `commands.md:17` say "loads only inside Electron / built for Electron's ABI", `ags-test-craft` rule 3 says handler tests run "inside Electron, because of the native module", `levels-and-overlap.md` and `coverage-and-break-it-once.md` plan a c8-in-Electron spike. The real coupling is `db.js:8,12` (`const { app } = require('electron'); app.getPath('userData')` at module load), not the binary.
- Impact: this is the biggest lever for goal (3). If `db.js` exposes `openDb(dir)` (or reads a path from env), handler/DB tests become plain `node --test` files with a fake `ipcMain` (they already inject one), c8 / `node --experimental-test-coverage` work with no Electron spike, and the 331 s `qs-to-invoice` style suites can run in parallel on a temp dir. `--experimental-test-coverage` already works on the unit suite today.
- Fix: correct the three statements; add a "decouple `db.js` from `electron`" refactor as the first slice of the test-suite phase (it is `db.js` outside v1-v7/`safeAddColumn`, so allowed, but it is startup code: protect with `startupGuard` and `chg035-v7-startup`). Keep the Electron-run only for window suites and `dist-smoke`.
- Confidence: high (executed).

### F6 - major - `pdf-print-notifications.md` documents APIs the app does not use
- Evidence: no `printToPDF` or `webContents.print(` anywhere in `main.cjs`, `ipcHandlers.js`, `preload.js`, `shared/`, `src/` (grep). Real pipeline: jsPDF in the renderer (`src/modules/*/generate*PDF.js`, `jspdf` in `package.json`) -> base64 over IPC -> `print:pdf` writes a temp file -> `PDFtoPrinter.exe` via `node-pdf-printer` (`shared/printPdf.js`, `main.cjs:497-`). The pack's long option list (`printBackground`, `preferCSSPageSize`, header/footer templates, `silent`/`deviceName`) is correct per [web-contents docs](https://www.electronjs.org/docs/latest/api/web-contents) but irrelevant, and it also mislocates PDF generation ("lives in `shared/printPdf.js` and the per-document `generate*PDF.js`": the latter are renderer files). "Not verified: PDF font embedding for Devanagari" is already answered in code: `generateInvoicePDF.js:4,41` registers `NotoSansDevanagariBase64`.
- Fix: rewrite the PDF section around jsPDF + autoTable + PDFtoPrinter (page size per document, font registration, `PDFtoPrinter` exit code 0 even for a missing printer - already documented in `shared/printPdf.js:1-8`, base64 size over IPC for large ledgers, temp-file cleanup). Keep one line saying `printToPDF` exists but is not used.
- Confidence: high.

### F7 - major - No way to pin or measure the React code the shrink targets
- Evidence: `tests/unit` is plain Node (regex-over-source tests such as `ipcParity`, `ledgerIdentityGuard`, `wholeRupeeGate`); UI tests are 7 focus-sensitive Electron window scripts; no jsdom/Testing Library/Vitest/Playwright dependency. The shrink protocol step 2-3 ("drive both copies through real inputs: what is rendered, what is written", "change one line, see a test fail") and code-craft rule 10 (coverage gate) cannot be met for `AddCustomerOrder/AddSupplierOrder` (828/825 lines), the account twins (1,033/1,009), `Invoice.jsx` (2,293). `coverage-and-break-it-once.md` says renderer coverage is "unverified, say not measured": the gate then degrades to "a written list", i.e. no gate, for ~70% of the target.
- Fix: make "add a component test harness" an explicit first slice before any page shrink: Vitest (Vite 8 native, reuses `vite.config.mjs`) + `@testing-library/react` + jsdom, with `window.api` stubbed to the real handlers on a temp DB (F5 makes that possible in one Node process) or a recorded fixture. Keep Electron window suites for focus/layout. Until that exists the protocol must say "page shrink is blocked", not "list the behaviours".
- Confidence: high that it is missing, medium on the tool choice.

### F8 - major - `sqlite-correctness.md` says the backup is "already the pattern in db.js"; it is not
- Evidence: `db.js:457-463` uses `fs.copyFileSync(dbPath, backupPath)` of the live file; a failed copy only `console.warn`s and the migration proceeds without a backup; nothing verifies the copy opens. The pack says "Use `db.backup(dest)`, never a file copy of a live DB ... verify the copy opens (already the pattern in `db.js`)". better-sqlite3's `.backup()` exists and is the right tool; a copy at startup before any write is acceptable in rollback-journal mode but not "the pattern".
- Fix: correct the sentence ("pre-migration copy is a file copy at startup, unverified; a failed copy does not stop the migration"); add a rule "a failed pre-migration backup stops the migration" and a follow-up change (see Missing #3, scheduled backups).
- Confidence: high.

### F9 - minor/major - Notifications: pack leaves "AppUserModelID" as "not verified"; docs and repo answer it, and the app likely has a defect
- Evidence: Electron [notifications tutorial](https://www.electronjs.org/docs/latest/tutorial/notifications): Windows needs a Start-menu shortcut with an AppUserModelID; Electron sets it automatically only for Squirrel.Windows; otherwise call `app.setAppUserModelId()`. electron-builder NSIS docs ask for `app.setAppUserModelId(appId)` in the main process before any window. This app builds NSIS (`package.json` build.win.target `nsis`, `appId software.amitgeneralstore.desktop`) and `grep setAppUserModelId main.cjs` is empty. The payment-reminder toast (`main.cjs:621-623`) may therefore not show, or show under an Electron name.
- Fix: pack: replace "not verified" by the rule "call `app.setAppUserModelId(<build.appId>)`; test the installed build". App: a small `fix` change (report to the owner, do not just edit). Also `Notification.handleActivation` exists and is Windows-only (docs read: correct in the pack).
- Confidence: medium (could not run the installer).

### F10 - minor - Integration pack rule 5 and checklist describe hardening the app does not have, without saying so
- Evidence: rule 5 "deny navigation and new windows from the renderer; no remote content": `grep` finds no `setWindowOpenHandler`, `will-navigate`, `openExternal` in app code; `index.html` has no CSP `<meta>`. Electron checklist items 7, 13, 14 ([security](https://www.electronjs.org/docs/latest/tutorial/security)). Low exposure today (no remote content, no links) but the pack presents it as a standing rule.
- Fix: add one sentence "not true today (main.cjs has no handlers, index.html has no CSP): tracked as hardening change" and queue it (Missing #5).
- Confidence: high.

### F11 - minor - Stryker claim is out of date
- Evidence: `research.md` and `coverage-and-break-it-once.md` say Stryker docs "do not mention `node:test`". The [tap-runner page](https://stryker-mutator.io/docs/stryker-js/tap-runner/) says TAP output comes from node-tap or "the built-in Node runner" and its default args include `--test-reporter=tap`; limits: a test is a whole file, each file its own process. So `node:test` is supported via the tap runner (coarse), command runner as fallback.
- Fix: update the sentence; keep "verify in a scratch folder"; scope to `shared/invoiceTotals.js`, `shared/ledgerGuards.js` only (the pack already says so). Note Node 26 may deprecate/alter the `tap` reporter: check the pinned Node.
- Confidence: medium-high.

### F12 - minor - arXiv 2511.04824 claims are not supported by what the abstract says
- Evidence: `code-craft/SKILL.md` rule 1-2 and `shrink-protocol.md` "Pitfalls" cite the study for "refactoring mixed into other commits", "no systematic check that behaviour was preserved", "duplication-removal is rare". The abstract I read (51,412 instances, 26.1% of commits target refactoring, rename variable 7.6%, change variable type 6.8%, small but significant gains) says none of those and does not describe how behaviour preservation was checked. They may be in the body; I could not confirm.
- Fix: cite only what the abstract states (agents favour low-level edits, small quality gains) or mark the rest "unverified".
- Confidence: medium.

### F13 - major (for the "minimal" goal) - `dialogs-and-focus.md` misses the native `<dialog>` element
- Evidence: reference tells the agent to build "one modal primitive that implements rules 1-5" by hand (`dialogFocus.js` already exists). `<dialog>.showModal()` provides top layer, inert background, focus trap, Esc, focus return and `::backdrop` with no JS, in Chromium (Electron 45). APG's rules 1-3 are exactly what it does natively. Hand-rolling replaces 53 modals with one ~150-line component; native replaces them with ~20 lines plus styling. I did not test it against the repo's `dialog-focus`/`paper-dialog` suites, so it needs a spike.
- Fix: add "default = native `<dialog>` + `showModal()`; hand-roll only for what it cannot do (documented why)"; the existing window suites are the acceptance test. Same for `popover` for menus.
- Confidence: medium-high.

### F14 - minor - Repo facts quoted: mostly true, a few drifted
Verified true today: `Invoice.jsx` 2,293; `ipcHandlers.js` 1,866; `CreateQuickSales.jsx` 1,195; account pages 1,033/1,009; order screens 828/825; `main.cjs` 713; 13 files with `<table`; `src/` ~17.6k lines; tests ~5.0k lines; foreign_keys only pragma (`db.js:17`); bundled SQLite 3.54.1 (executed); the v7 rebuild note.
Wrong or inconsistent:
- Handler count: `ipcHandlers.js` has 77 `ipcMain.handle`, `main.cjs` has 4 more, allow-list has 80, `auth:login` is invoked by `exposed.login` outside the allow-list (`preload.js` Auth block). Packs say "about 80" (SKILL.md, code-map, duplication table), "77" (ipc-contract) and "80 near-identical handlers" (backend-craft description). "A channel cannot be exposed without being registered" is therefore not what the allow-list gives today; `auth:login` is the exception. State: 81 channels, 77 in `ipcHandlers.js`.
- `ags-ui-craft` / forms / formats say "One helper (`formatMoney`)": no such function; `src/utils/formatMoney.js` exports `formatWhole, formatRupees, formatRate, formatRateRupees, formatExact`, deliberately different (rates and exact amounts keep decimals). The "no ad hoc `toLocaleString`" rule also meets `formatWhole` itself (it uses `toLocaleString`) and `ipcHandlers.js` notification text.
- "~53 modals": I count 27 `fixed inset-0` in `src/**/*.jsx`; the 53 may count usages, not definitions. Say which.
- Unit tests: `CLAUDE.md` says ~140, now 204 (run). `levels-and-overlap.md` says ~18 s, measured 8.8 s here (machine dependent: drop the number).
- "~1,700 fractional quantities / ~700 lines on deleted products" (`gotchas.md:8`, `migrations-and-risk.md:16`): taken from PROD rehearsals; I may not open the PROD copy, so unverified; `docs/code_review_findings.md` records only 14 fractional quantities in the older test DB. Keep, but cite the report/date.
- `src/styles/tokens.css`, `.claude/design/PRODUCT.md` do not exist (the pack says so). Tailwind 4 has no `@theme` block in `src` and JSX holds 1,862 hex literals: the "tokens" step should say "Tailwind 4 `@theme` variables in one CSS file" so utilities derive from them.
- Fix: correct once, then point everything at `code-map.md` as the only place with counts (guide rule "each fact lives in one place").
- Confidence: high on the numbers I ran.

### F15 - minor - Harness code makes `npm run lint` fail
- Evidence: `npx eslint .` reports 21 errors, all in harness files (`.claude/hooks/*.js`, `.claude/hooks/lib/*.js`, `scripts/check-harness.js`: unused `catch (e)` bindings, one `no-control-regex`). `CLAUDE.md` says "0 errors expected"; `ags-verify` runs lint. A reviewer or QA step will report red for reasons unrelated to any change.
- Fix: `catch {` (optional catch binding), `// eslint-disable-next-line no-control-regex`, or exclude `.claude/**` in `eslint.config.mjs`. Do it as harness maintenance, not slipped into a feature change.
- Confidence: high.

### F16 - minor - Internal contradictions and weak steps in `ags-code-craft`
- Rule 7 "rule of three before extracting something that exists only twice" vs the plan to merge the two 95%-identical order screens and the account twins (exactly two copies). Add the exception: measured near-identity plus known drift (the repo's own code review shows the twins already diverged) justifies two.
- Shrink step 3 "change one line, see a test fail" proves little (one failing test). For money/ledger shrinks require a mutation pass (F11) or at least several distinct breaks.
- Rule 10 gate cannot be met today (F5, F7); say what to do until it can.
- Locked baseline tests: `ipc-contract.md` says "update `ipcParity`/`ledgerIdentityGuard` in the same slice as an explicit EDIT", but hooks lock baseline tests; say who unlocks (the tester hat, recorded) so an agent does not stall or route around the hook. Also: several of those safety tests are regexes over source text, which `ags-test-craft` rule 1 itself calls structure-coupled; list them for conversion to behaviour tests (F5 makes that cheap).
- Confidence: medium-high.

### F17 - minor - Rules that are cargo or over-prescribed
- "`.immediate` where it writes" (`backend-craft` rule 4, `sqlite-correctness.md`): single connection (`requestSingleInstanceLock` at `main.cjs:26` plus one handle), so `BEGIN IMMEDIATE` vs deferred cannot differ; zero current uses. Harmless; say "only matters with a second connection (scripts, backup)". Nested calls become savepoints regardless (doc read).
- WAL paragraph is sound but omits that WAL needs shared memory on one host: the DB lives in `%APPDATA%\Roaming`, which can be a redirected/roaming profile on domain machines; one more reason to keep it a separate, rehearsed change.
- `synchronous` / `SQLITE_DEFAULT_WAL_SYNCHRONOUS=1`, `SQLITE_DEFAULT_FOREIGN_KEYS=1`: correct (compilation.md read). Worth adding from the same page: `SQLITE_DQS=0` (double-quoted string literals are errors; relevant when an agent writes SQL).
- Confidence: high.

### F18 - minor - Skill format against Anthropic's guidance
Good: names <= 64, lowercase-hyphen, no reserved words; descriptions 197-467 chars (limit 1,024), third person, trigger words; SKILL.md bodies 29-69 lines (limit 500); references one level deep, each with a "Contents" line; checklists inside SKILL.md because `skills:` preload injects the full SKILL.md at startup (skills doc read: "the full skill content is injected at startup"; references are not) ; `disable-model-invocation: true` on owner-only skills (docs: also blocks preloading). Issues:
- Every pack's SKILL.md ends with a "Sources:" paragraph and dated measurements; that is paid on every load (and by the reviewer, which preloads `ags-code-craft`). Official guidance: avoid time-sensitive content, challenge every paragraph. Move sources to `research.md`/references; keep dated numbers only in `references/duplication-in-this-app.md` (already dated) and out of descriptions ("80 near-identical handlers" is in `ags-backend-craft`'s description).
- Facts repeated in `CLAUDE.md`, `ags-erp-knowledge/references/invariants.md`, `backend-craft/SKILL.md` and `ledger-and-money.md` (money, ledger identity, status). They already disagree on counts (F14). Keep the rule text in `invariants.md` only; packs link to it.
- Guide section 3 says `claude plugin validate .claude/skills` (Claude Code >= 2.1.233) and that unknown frontmatter keys are "a hard error" on claude.ai/API. I did not find either on the skills page (read 100k of 109k chars) or the best-practices page; mark unverified or remove. The guide also does not mention the official preference for gerund-style names (`ags-` activity names are acceptable).
- Guide's "first ~5,000 tokens / 25,000 shared" after compaction and the 1,536-char listing cap: confirmed by the skills page.
- Reviewer agent preloads three skills (about 90 lines) and is told to read other packs "yourself": that is advice, not enforcement. Acceptable, but record in `skill-feedback` how often it skips them.
- Confidence: medium-high.

### F19 - minor - UI pack and React 19
- `react-state.md` is correct and well sourced. React 19.2 adds `useEffectEvent`, which resolves most legitimate "run once / do not re-run on this value" cases behind the 29 intentional `exhaustive-deps` warnings; the pack says "do not fix blindly" but offers no fix. `eslint-plugin-react-hooks` v7 (in `package.json`) also ships React-Compiler-derived rules: worth enabling as an "errors only" set; the React Compiler itself could remove hand-written `useMemo/useCallback` (shrink) but is a build change: later.
- "Pending blocks a double submit": React 19 `useTransition`/`useActionState` give `isPending`; a ref guard is still needed for async handlers outside transitions. Name one convention.
- APG items checked correct: dialog rules 1-5, grid keyboard model, "do not turn every list into a grid".
- `Intl.NumberFormat('en-IN')` grouping (lakh/crore) correct. The pack tells agents to format "0 fraction digits for whole rupees" but legacy supplier rows carry paise (the repo's own `ledgerPdfLayout` test says "with paise as before"): rounding for display hides a real difference. State: whole-rupee display only where data is whole; legacy paise rows keep decimals.
- Confidence: medium.

---

## What the packs get right (verified)
- SQLite 12-step table rebuild order, "rename new_X into X, never rename the old table first" and the `foreign_key_check` step match the [ALTER TABLE page](https://www.sqlite.org/lang_altertable.html) verbatim; `foreign_keys` pragma is a no-op inside a transaction; `integrity_check` does not report FK violations; `ADD COLUMN ... REFERENCES` needs a NULL default; STRICT/CHECK cannot be added in place.
- better-sqlite3: `SQLITE_DEFAULT_FOREIGN_KEYS=1`, `SQLITE_DEFAULT_WAL_SYNCHRONOUS=1`, SQLite 3.54.1 on master and in the installed package (executed); `db.pragma()` preferred; check `db.inTransaction` after catching; nested transaction = savepoint; no built-in statement cache.
- Electron: `printToPDF` option list and defaults, `print()` page-size rule, `Notification` `id`/`groupId`/`urgency` semantics and `handleActivation` (Windows) are all correct per the docs.
- The "do not generalise invoice create/update, payments, ledger side effects" fence is exactly right for this repo; so are "one family at a time", "keep today's `{success}|{error}` shape", and "migrate behind `ipcParity`".
- Pinning before shrinking (characterization, with "surprising behaviour becomes an owner question"), one kind of change per commit, measured targets, "stopping early is a valid result", Metz's undo-the-abstraction rule: these are the right brakes against golfing and over-abstraction.
- Honest labelling: "(judgement)", "not verified", source confidence table in `research.md`; mapping of reasons to rules.
- Harness checks: 64/64, hook tests 48/48, unit 204/204; no broken links or names that `harness:check` can see.

---

## Missing, ranked (worth doing now vs later)

Now (before the first real shrink change):
1. **Decouple `db.js` from `electron` (open by path) and move handler/DB tests to plain `node --test` + coverage** (F5). Unlocks goal 3 (one suite, measured coverage, faster), removes the Electron c8 spike, lets `ipcParity`-style regex tests be replaced by behaviour tests.
2. **Component-test harness for the renderer** (F7): Vitest + Testing Library + jsdom (or Playwright-Electron for a few journeys). Without it goal 1 on the React side is unprovable.
3. **Real backups of the ledger**: scheduled `db.backup()` into a user-visible folder with rotation (e.g. daily, keep 14), verified open + `integrity_check`, a restore step in `docs/USER_GUIDE`; stop the migration when the pre-migration copy fails (F8). Highest business risk in the app; not covered by any pack.
4. **File logging + crash handling**: `wrap()` turns every failure into `{ error }` plus `console.error`, invisible after the fact. Add a small rotating log in `userData/logs` (a 40-line logger, or `electron-log` if approved), `process.on('uncaughtException'/'unhandledRejection')`, `webContents.on('render-process-gone'/'unresponsive')` (none in `main.cjs`). A shop owner can then attach a log to a bug.
5. **AppUserModelID fix** (F9): tiny, user-visible.
6. **Lint the minimal-code rules**: ESLint `max-lines` (warn 600, matches code-craft), `complexity`, `no-unused-vars`, react-hooks v7 rules; `jscpd` for the duplicate report and `knip` for dead exports/files, both as read-only scripts feeding the planned size report. Evidence beats the "delete first" paragraph.

Soon (one hardening change, plus a packaged smoke run):
7. Electron hardening trio: `will-navigate` + `setWindowOpenHandler` deny, a CSP `<meta>` (`default-src 'self'`, `connect-src 'none'`: the renderer does no network), explicit `sandbox: true`, sender check by URL (F2, F10). Then **fuses** via electron-builder's `electronFuses` (`RunAsNode` off, `EnableNodeCliInspectArguments` off, `OnlyLoadAppFromAsar` on, `EnableEmbeddedAsarIntegrityValidation` on): cheap, but note `ELECTRON_RUN_AS_NODE` use in dev tooling is unaffected (fuses apply to the packaged binary only); verify with `smoke:packaged`.
8. JSDoc types, not TypeScript: `// @ts-check` plus typedefs on `shared/` and the IPC payload contracts, run by `tsc --noEmit --checkJs` in CI. Catches money/ledger argument mistakes without a rewrite.
9. Dependency policy: pin and review each new package (the owner rule exists), `npm audit` read in verify, `npm ci` in release; `package.json` still has a stale `asarUnpack` `backend/**/*.db`.
10. Accessibility tests beyond lint: one axe check inside the window suites for the main journeys (lint:a11y exists).

Later / probably never for a single shop:
11. Code signing (SmartScreen warning) and auto-update: a manual installer with a verified backup is more appropriate than `electron-updater` for one shop with a ledger; revisit if a second site appears.
12. Bundle/startup measurement (routes are already lazy; measure `ready-to-show` once, only optimise if >2 s on the shop PC); React Compiler; TanStack Table (pack already defers correctly).
13. Error boundaries: route-level `errorElement` already exists (`src/App.jsx:12-13`); add one around each module only if logs (item 4) show render crashes.

---

## What I could not verify
- Anything in `docs/erp-PROD.db` or the live AppData database (not opened by instruction): the "~1,700 fractional quantities", "~700 lines on deleted products" and "paise in old supplier rows" statements.
- That Windows toasts fail without `setAppUserModelId` in this installed NSIS build (needs the installer and a clean profile). The docs support the requirement; the symptom is unconfirmed.
- Whether native `<dialog>` passes the existing `dialog-focus` / `paper-dialog` window suites (not spiked; those suites need the screen).
- Whether the installed packaged app really runs with sandbox on (default says yes; not inspected at runtime) and what `senderFrame.origin` returns for this `file://` page (not run in a window).
- Stryker under `node:test` end to end, and c8/Node coverage of the Electron window suites.
- The arXiv study's full text (only the abstract), Claude Code `claude plugin validate`, and the "hard error on unknown keys" claim for claude.ai/API.
- The ~53 hand-rolled modal count and the 331 s suite timing.
- Hook behaviour beyond `npm run test:harness`; I did not re-audit the hooks (out of scope for this change).
