# Baseline results — clean `main` after 2.8.0 (2026-12-28)

Recorded before any cleanup work starts, so later "nothing broke" claims have a "before". Commit under test: `2058a8e` (merge of PR #1) plus doc-only edits.
Machine: Windows 11, Node 26, Electron 45.6, Vite 8.4. Run order: non-window checks first, the window suites last.

| Check | Result | Time |
|---|---|---|
| `npm test` (unit) | **204 / 204 pass** | 18 s |
| `npm run lint` | **0 errors**, 29 warnings (the known `react-hooks/exhaustive-deps` set, To-Do D7) | 16 s |
| `npm run lint:a11y` | pass (no findings) | 9 s |
| `npx vite build` | **builds** (only the usual chunk-size / code-splitting hints) | 16 s |
| `test:integration` (a01 invoice totals) | pass, 12 checks | 22 s |
| `test:integration:price-list` | pass | 8 s |
| `test:integration:quick-sales` | pass, 20 checks | 6 s |
| `test:integration:startup` (v7 startup) | pass | 23 s |
| `test:integration:qs-to-invoice` | pass — **but takes 331 s** (the slowest suite, worth a look in the test rework) | 331 s |
| `test:integration:orders` | pass | 9 s |
| `test:integration:ledger-identity` (customer + supplier) | pass | 13 s |
| `test:integration:decimal-rates` | pass | 9 s |
| `test:integration:settle` | pass | 8 s |
| `test:integration:release-fixes` | pass | 10 s |
| `test:integration:dist-smoke` (real built app) | pass | 18 s |
| Window: `quick-sale-ui`, `quick-sale-to-invoice`, `invoice-pricelist-sync` | pass | 30 / 22 / 26 s |
| Window: `sidebar`, `ledger-layout` (Jama \| Maal side by side), `date-input` | pass | 18 / 28 / 14 s |
| Window: `dialog-focus`, `paper-dialog` | **failed on the first run, passed on re-run** (see below) | — |

## The two first-run window failures
- `paper-dialog`: all 7 functional checks passed; it failed at the final **screenshot** step with "Current display surface not available for capture" — a screen/display condition, not application logic.
- `dialog-focus`: a focus assertion (`opener` vs `a`) failed once; two re-runs passed 6/6.
- Re-run on the same code: `dialog-focus` 6/6 twice, `paper-dialog` 8/8. **Conclusion: environment- or focus-sensitive, not a defect in the app.** Window suites must run with nothing else using the screen. Worth hardening in the test rework (retry on focus loss; skip the screenshot step when capture is unavailable, with a clear message).

## Not covered by this baseline
`npm run smoke:packaged` (needs a packaged build), `npm run report:prod-readiness` (needs a copy of the real DB), the owner's manual checks in `docs/testing.md`.

## Notes found while running
- The local `node_modules` now match `package.json` (the earlier "vite 6 vs 8" mismatch no longer applies; the build works).
- `docs/erp.db` (tracked in git, 270 KB): see TRACKER item E0-5 — owner to confirm it is test data.
