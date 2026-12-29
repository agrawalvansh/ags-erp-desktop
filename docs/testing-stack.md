# Testing stack: what we have, what we chose, what the spikes must prove

Status (2026-12-29): the **current** part is measured. The **target** part is the owner's decision D-5 ("use the recommended layered setup; verify during implementation, switch only if something fits better"). Nothing in the target column is installed yet. Each tool is unverified for this exact stack (Electron 45, Vite 8, React 19) until its spike passes. How to write tests (rules, checklist): `ags-test-craft`. Tracker items: E2-0 to E2-6 in [TRACKER.md](TRACKER.md).

## 1. Current setup (measured 2026-12-29)
| Layer | Tool and command | What it covers | Weak points |
|---|---|---|---|
| Unit | `node --test tests/unit` (`npm test`), 25 files, 204 tests, plain Node | pure rules in `shared/` and `src/utils/` (money, status, formatting, parsers, PDF layout helpers) | several files read source text with regexes (`ipcParity`, `ledgerIdentityGuard`, `invoiceStatus`, `wholeRupeeGate`): they break when code moves and prove structure, not behaviour |
| Handlers + database | 13 scripts run as `electron tests/integration/<name>.cjs`, real temporary database, fake `ipcMain` | handlers, SQL, triggers, migrations, the real `db.js` | run inside Electron only because `db.js` calls `require('electron').app.getPath(...)` at load (better-sqlite3 13 loads in plain Node); the slowest suite takes minutes |
| Window (real UI) | 8 scripts that open real Electron windows (`sidebar`, `ledger-layout`, `date-input`, `dialog-focus`, `paper-dialog`, `quick-sale-ui`, `quick-sale-to-invoice`, `invoice-pricelist-sync`) | focus, layout, dialogs, the quick-sale journeys | home-made harness, needs the screen and focus (two were flaky once), no shared helpers |
| Built app | `test:integration:dist-smoke`, `smoke:packaged` | the built and the packaged app start and open their DB | few checks |
| Static | `npm run lint`, `npm run lint:a11y` | code rules, accessibility lint | 0 errors, 29 known warnings |
| Harness | `npm run test:harness`, `npm run harness:check` | hooks and harness structure | n/a to the app |
| Missing | component tests for React pages, a coverage number, mutation checks, automated accessibility checks on running screens | | a React page clean-up cannot be pinned without them |

## 2. Target stack (decision D-5)
| Layer | Tool | Proves | Install status |
|---|---|---|---|
| Rules and handlers | **`node --test`** (kept) + Node's built-in coverage, or `c8` | business rules; every handler on a real temporary DB, with a fake `ipcMain`; the migrations | none needed (`c8` is pre-approved) |
| React pages | **Vitest + Testing Library** (jsdom, or Vitest's real-browser mode), `window.api` stubbed on a real temp DB | what a page renders and sends, so pages can be pinned before a shrink | **new install: owner approval needed** |
| Whole app, real windows | **Playwright** with its Electron support (`_electron.launch`), accessibility-first locators, plus **axe** checks | the real journeys (invoice, payment, convert a quick sale), focus, dialogs, no dependence on screen focus | Playwright pre-approved if its spike works; axe is **new: ask** |
| Money and ledger rules | **Stryker** mutation checks, scoped to `shared/invoiceTotals.js`, `shared/ledgerGuards.js` and similar | the tests actually notice a broken rule | **new: ask** |
| Built and packaged app | existing `dist-smoke` and `smoke:packaged` | the installer output starts and opens its DB | kept |
| Static | ESLint, `jsx-a11y` (kept); later `max-lines`/`complexity` rules and react-hooks v7 rules | size and hook rules | config change through the harness |

**What stays manual (nothing covers it):** the real printer, the Windows reminder toast (owner tests by hand), WhatsApp paste, the installer on the shop PC, and the look itself (the owner approves it at G2/G3).

## 3. Coverage approach
Report first, set a floor second. Step 1: baseline per file for what can be measured today (the unit suite; the handlers after spike S1). Step 2: the owner sets one "do not go down" floor. Per-area targets come only after numbers exist. The real goal is every behaviour, invariant and error path traced to a test (the matrix in `docs/audit/test-matrix.md`); line coverage is a signal (Fowler: upper 80s-90s with thoughtful testing, suspicious of 100%). React pages and window flows may stay "not measured" for a while; the list of pinned behaviours is the substitute.

## 4. Spikes: each must pass before its tool becomes part of the suite
Time-box about half a day each. A spike changes nothing in the app and runs in a scratch folder; any install is read and version-pinned first (owner rule).
| # | Question | Passes when | If it fails |
|---|---|---|---|
| S1 | Can `db.js` open a DB by path so a handler test runs under plain `node --test`? | a handler test runs in plain Node on a temp DB and the startup guard tests still pass | keep Electron-run integration scripts; coverage for handlers then needs the Electron route (`NODE_V8_COVERAGE`) |
| S2 | Does Node's built-in coverage (or `c8`) give a per-file report for S1's tests? | a per-file percentage for `shared/` and `ipcHandlers.js` | try `c8`; otherwise report "not measured" for handlers |
| S3 | Does Vitest (with Vite 8, React 19) run one real page with Testing Library and a stubbed `window.api`? | a small existing page (for example a quick-sale list) renders, a click sends the right call | try Vitest's real-browser mode; or Playwright for components |
| S4 | Does Playwright launch this Electron 45 app (dev build and packaged), with a temporary user-data folder, and drive one journey without needing screen focus? | one quick-sale journey passes twice in a row with the screen busy | keep the home-made window scripts, move shared helpers into one file |
| S5 | Does axe run on a screen through Playwright without noise from known issues? | one report on one screen | keep `lint:a11y` only |
| S6 | Does Stryker run on `shared/invoiceTotals.js` with the `node:test` suite (tap or command runner) in reasonable time? | a mutation score and a list of surviving mutants | write the "break it once" checks by hand for the money rules |

## 5. Moving the existing tests (the tester hat decides per row in the matrix)
- Unit tests stay; the regex-over-source safety tests become behaviour tests after S1 (E2-6).
- The 13 integration scripts become `node --test` handler suites, grouped by feature (invoices, ledgers, orders, quick sales, price list, migrations), named by behaviour, not by ticket.
- The 8 window scripts become Playwright journeys if S4 passes: the existing ones are valued and kept as the source of what to check, then retired one by one only when a replacement covers the same behaviour.
- New React component tests are written before any page shrink; no page is shrunk without them.
- The size, reuse and coverage rows in every slice report show the effect.

## 6. Open points (decided later, with the first real change)
Vitest versus Playwright for components (S3/S4 decide); whether to move node:test to Vitest for one merged coverage report; the coverage floor; CI (none exists today).

## 7. Sources and confidence
Playwright Electron launch and isolation advice, Vitest browser mode, Electron testing layering: secondary guides and Electron's testing page (medium-low; versions not confirmed for this stack). `node --test --experimental-test-coverage`, `better-sqlite3` in plain Node, Stryker's TAP runner: executed or read in full by the senior-developer review. Fowler on coverage and the test pyramid, Kent C. Dodds on the testing trophy: full text. Details and levels: [harness/research.md](harness/research.md).
