# Dependency upgrade — December 2026 (part of release 2.8.0)

Every package was brought to the **latest stable version that works with the rest**, **one package at a time**, **Electron last**. After each step the full gate had to be green before the step was committed (branch `deps-upgrade-2026-12`, one commit per step).

**The gate (every step):** `npm test` · `npm run lint` (0 errors) · `npm run lint:a11y` · `vite build` · all **18** integration suites (7 of them open real windows) including the new **dist smoke test** that runs the real `main.cjs` + preload + the Vite-built `dist/`. For the build / native / Electron steps also the **packaged app** (`electron-builder --dir`, then `npm run smoke:packaged`).

## Result

| Package | Before | After | Risk | What it needed |
|---|---|---|---|---|
| **electron** | 37.10.3 | **45.6.0** (Chromium 156, Node 24.23) | high | nothing in the app code; tests moved to the `console-message` event-object form |
| **electron-builder** | 24.13.3 | **26.18.1** | high | removed the obsolete setting `includeSubNodeModules` (already at its default); `npmRebuild: false` |
| **vite** | 6.4.1 | **8.4.1** (Rolldown) | high | `vite.config.mjs` migrated (see below) |
| @vitejs/plugin-react | 4.7.0 | 6.3.1 | medium | moves together with Vite 8 |
| **better-sqlite3** | 12.2.0 | **13.2.0** (SQLite 3.54.1) | high | none — ships a ready Windows binary (N-API), nothing to compile |
| lucide-react | 0.511.0 | 1.86.0 | medium | none — all 45 icons the app uses still exist (new test guards it) |
| eslint-plugin-react-hooks | 5.2.0 | 7.1.1 | medium | the two classic rules are set explicitly (see "Findings") |
| react, react-dom | 19.1.1 | 19.3.1 | low | — |
| react-router-dom | 7.8.0 | 7.18.7 | low | fixes an audit advisory |
| tailwindcss, @tailwindcss/vite | 4.1.11 | 4.3.5 | low | — |
| react-hot-toast | 2.5.2 | 2.6.1 | low | — |
| jspdf-autotable | 5.0.7 | 5.0.9 | low | — (PDF layout tests unchanged) |
| eslint, @eslint/js | 9.33.0 | 9.39.5 | low | **held at 9** (see below) |
| eslint-plugin-react-refresh | 0.4.20 | 0.5.8 | low | — |
| globals | 16.3.0 | 17.15.0 | low | — |
| esbuild (devDependency) | 0.25.8 (hidden, via Vite 6) | **0.28.2, now explicit** | low | 10 test files use it |
| transitive packages | — | `npm audit fix` | low | no `--force` |
| `jspdf`, `node-pdf-printer`, `@fontsource-variable/inter`, `eslint-plugin-react`, `eslint-plugin-jsx-a11y` | — | already latest | — | — |

**Security audit:** 36 issues (2 critical, 26 high) → **7 (6 moderate, 1 high)**. The 7 left are all inside electron-builder's own **build-time** dependencies (`tar` 7.x and `minimatch`, pinned by `app-builder-lib`); none is shipped inside the app. npm's suggested "fix" is a *downgrade* of electron-builder, so it was not applied. They go away when electron-builder updates its pins.

**Tests:** unit 177 → **179** (icon guard), integration 17 → **18** suites (dist smoke), plus `npm run smoke:packaged`. Everything green on Electron 45. The app code needed **no change** for Electron 45 (the preload only requires `electron`; the PDF "Save as" dialog already sets its own default folder, which Electron 43 changed; the installer is 64-bit, Electron 44 dropped 32-bit).

**Bundle (production):** `console.log/warn/debug/info` calls in the bundle: 0 before and after (`console.error` kept); size 1,950 KB → 2,003 KB (+3 %); build time about 8 s → 3–5 s on this laptop.

## Configuration changes made

- **`vite.config.mjs`** (Vite 8 = Rolldown): `esbuild.pure` is ignored by Vite 8 → replaced by `build.rolldownOptions.treeshake.manualPureFunctions` (still strips the four console methods, keeps `console.error`); the object form of `manualChunks` no longer exists → `output.codeSplitting.groups` (same `vendor-pdf` and `vendor-router` chunks); `commonjsOptions` is a no-op (Rolldown handles CommonJS; the money code in `shared/` is proven by the smoke test).
- **`eslint.config.mjs`:** `reactHooks.configs.recommended.rules` replaced by `rules-of-hooks: error` and `exhaustive-deps: warn`.
- **`package.json`:** `build.includeSubNodeModules` removed; `build.npmRebuild: false`; `engines.node >= 22.12.0`; `esbuild` explicit devDependency; new scripts `test:integration:dist-smoke`, `smoke:packaged`.
- **New tests:** `tests/unit/lucideIcons.test.js`, `tests/integration/dist-smoke.cjs`, `scripts/packaged-smoke.cjs`.

## Requirements to know

- **Node ≥ 22.12** on every PC that builds (Vite 8 needs 20.19+/22.12+, better-sqlite3 13 needs 22+). The owner confirmed Node 22+ on the installer laptop; check it is 22.12 or newer.
- Since Electron 42 `npm install` no longer downloads the Electron binary; it downloads on first run (and `electron-builder` downloads it when packaging). On a PC without internet access to GitHub the first run needs that download.
- The installer must still be built on the owner's other laptop (this corporate laptop cannot create the Windows installer: symlink privilege). `npm run build:win` there, then install over the old version and open it.

## Findings (not changed on purpose)

1. **ESLint stays on 9.39.5.** The latest is 10.16, but `eslint-plugin-react` and `eslint-plugin-jsx-a11y` (both already at their latest version) only support ESLint ≤ 9. Revisit when they do.
2. **React Compiler readiness: 79 lint hints.** eslint-plugin-react-hooks 7's default set adds ~14 compiler rules; on this code base they report 50 × "setState inside an effect", 14 × refs read during render, 8 × components created inside components (`CustomerOrder.jsx`, `SupplierOrder.jsx`), 5 × immutability, 2 × impure call during render (`NavBar.jsx`, `NotificationsPage.jsx`). They are hints for an optional future React Compiler, **not bugs**, so they are not enabled. List: `docs/dependency-upgrade-2026-12.md` (this file).
3. **npm 11 install-scripts:** `npm install-scripts ls` shows 5 packages with install scripts not covered by an `allowScripts` policy (`@tailwindcss/oxide`, `better-sqlite3`, `core-js`, `electron`, `esbuild`). Only a warning today; declaring the policy is supply-chain hardening for later.
4. **Installer size:** the package contains better-sqlite3 binaries for macOS and Linux as well (~11 MB, unused on Windows). Can be excluded with a `files` rule if the installer size matters.
5. **Window tests are focus-sensitive:** the hover / keyboard window suites occasionally fail when someone uses the mouse or keyboard while they run (they passed on rerun every time, and nothing in the app changed). The gate retries a failing suite; do not touch the PC while `test:integration:*` window suites run.
6. **Deprecated lucide names still work:** `Edit`, `AlertTriangle`, `AlertCircle`, `CheckCircle2`, `Home`, `Filter` are kept as aliases; the current names (`SquarePen`, `TriangleAlert`, `CircleAlert`, `CircleCheck`, `House`, `Funnel`) exist too. Renaming the imports is optional future-proofing.

## New features found — ideas for AGS ERP (nothing implemented)

*(Each item says where it was found. "Not verified here" = from general knowledge, not from the release notes read in this session.)*

**Electron 45 / Chromium 156**
- **Paper size to the printer** — Electron's `webContents.print({ silent, deviceName, pageSize })` can hand A5 / A4 to the driver (backlog **N4 / CHG-023**, today the paper is chosen in the dialog and loaded by hand). *Not verified here*; needs a real test print on the Brother.
- **Async `safeStorage`** (`encryptStringAsync` …, named in the Electron 45 notes): keep a secret (for example the key of an encrypted backup) in the Windows credential store instead of a file.
- **`navigator.clipboard`** (promise based, Electron 44): "copy invoice number / balance" buttons.
- **Security hardening already included:** sandboxed `window.open` children (45), `npm install --ignore-scripts` works with Electron (42).

**React 19.2 / 19.3**
- **`<Activity>`** (19.2): keep a screen mounted but hidden so its state survives — for example the Price List filter / scroll position and a half-typed invoice when the user opens another menu item.
- **`useEffectEvent`** (19.2): read the latest state inside keyboard / IPC listeners without re-subscribing — would remove many of the 29 `exhaustive-deps` warnings (Ctrl+S, Ctrl+P handlers).
- **`<ViewTransition>`** (stable in 19.3): smooth modal / page changes.
- **Fragment refs** (19.3): focus the first field of a grouped section without extra wrapper elements.
- **Performance tracks** (19.2): profile the long invoice / ledger lists in Chrome DevTools.

**React Router 7.18**
- **`RouterProvider onError`** (stable since 7.11): one place to write router errors to a local log file. *Note:* router 8 fixes several `useBlocker` bugs (this app relies on `useBlocker`); worth a separate upgrade later.

**Tailwind 4.3**
- **`scrollbar-*` utilities and `scrollbar-gutter-stable`**: styled scrollbars in the long tables, no layout jump.
- **`tabular-nums` / `font-features-*`** (4.2): aligned digits in money columns (ledgers, invoices, price list).

**better-sqlite3 13**
- **`db.explain()` and `statement.toString()`**: find slow ledger / report queries.
- **Prebuilt N-API binary:** no compiler (Visual Studio Build Tools) is needed any more to build the installer, and the binary no longer depends on the Electron version.

**Vite 8 / toolchain**
- Much faster production builds (measured 8 s → 3–5 s here).

**lucide-react 1.x / react-hot-toast 2.6**
- Icons are `aria-hidden` by default (better accessibility for free).
- **Multiple toasters** (`toasterId`): a separate toaster for print results and errors, so they never hide the sales confirmations.

**eslint-plugin-react-hooks 7**
- The 79 React-Compiler hints above are the starting list for adopting the optional React Compiler (automatic memoisation) later.

## What the owner should check (CHG-039 in `docs/changes.md`)

Start the app on a **copy** of `erp.db`; Quick Sale → Convert → Invoice → Save; a Marathi print; one real print on the Brother (A5 and A4); build the installer on the other laptop, install over the old version and open it; look at the icons and toasts once (new library versions).
