# Commands (checked against package.json, 2026-12-28)

| Purpose | Command | Notes |
|---|---|---|
| Unit tests (plain Node) | `npm test` | 204 tests at the 2.8.0 baseline, ~18 s |
| Lint / a11y lint | `npm run lint` · `npm run lint:a11y` | lint: 0 errors, 29 known warnings (To-Do D7) |
| Build the UI | `npx vite build` | needed before `dist-smoke` |
| Integration suites (run inside Electron) | `npm run test:integration` (invoice totals), `:price-list`, `:quick-sales`, `:startup`, `:qs-to-invoice` (slow, ~330 s), `:orders`, `:ledger-identity`, `:decimal-rates`, `:settle`, `:release-fixes`, `:dist-smoke` | each prints "All N checks passed" |
| **Window suites** (open real windows) | `:quick-sale-ui`, `:quick-sale-to-invoice`, `:invoice-pricelist-sync`, `:sidebar`, `:ledger-layout`, `:date-input`, `:dialog-focus`, `:paper-dialog` | run LAST; **hands off keyboard and mouse**; `dialog-focus` and `paper-dialog` were flaky once (screen/focus) and passed on re-run |
| Harness checks | `npm run harness:check` · `npm run test:harness` | structure/docs/secrets/frozen check (also validates change folders); hook tests (pass + block case per rule). **`ags-verify` runs `harness:check` every time** |
| Real built app / packaged app | `npm run test:integration:dist-smoke` · `npm run smoke:packaged` | packaged needs `npx electron-builder --dir -c.win.signAndEditExecutable=false` |
| Upgrade rehearsal on a COPY of real data | `COMPARE_DB=docs/erp-PROD.db npm run report:prod-readiness` | read-only; never run against the live DB |
| Frozen-migration check | `node .claude/hooks/lib/freeze.js check` | part of `harness:check` |
| Run the app | `npm run dev` (full build + Electron relaunch, no HMR) | |

Planned: `npm run verify` (lint, a11y lint, unit, integration, window suites last) arrives with the test-suite phase; until then the conductor runs the list above (`ags-verify`).
Native-module note (corrected 2026-12-29, verified by running it): `better-sqlite3` 13 is a Node-API addon and loads in plain Node as well as in Electron. The integration suites run inside Electron today only because `db.js` calls `require('electron').app.getPath(...)` when it loads. Opening the DB by path instead would let handler and DB tests run under plain `node --test` with built-in coverage (tracker E2-2, first slice of the test-suite phase).
