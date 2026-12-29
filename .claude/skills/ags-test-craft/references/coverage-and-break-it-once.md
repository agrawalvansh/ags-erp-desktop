# Coverage and "break it once"

Contents: what coverage tells you · reporting · setting up c8 (phase-2 spike) · break it once · Stryker

## What coverage tells you (Fowler, TestCoverage, full text)
It shows which code no test touches. It does not show how good the tests are: a test with no assertion still covers lines. A target is easy to game. Fowler expects the upper 80s to 90s from thoughtful testing and is suspicious of 100%. Too many tests show up as simple changes causing long test edits, usually from duplication.

## How this project uses it
- Report `c8` coverage per file for every file a change touches; record before and after in the slice report.
- The shrink gate (`ags-code-craft` rule 10): the area's behaviours are pinned and its coverage recorded before code moves.
- Use the report to find unpinned code, then write a behaviour test; never write a test only to raise a number.
- Targets are set per area at G1 (judgement): high on `shared/`, `ipcHandlers.js`, `db.js`; lower where only window tests can reach.

## The chosen stack (owner decision D-5, 2026-12-29; verify at implementation, switch only if something fits better)
Rules and handlers: `node --test` (after `db.js` opens by path). React pages: Vitest + Testing Library (jsdom, or its real-browser mode). Whole app in real windows: Playwright `_electron` replacing the home-made window scripts, plus axe checks. Money and ledger code: Stryker mutation checks. Packaged smoke kept. Each part is unverified for this exact stack (Electron 45, Vite 8, React 19): the first slice is a spike for each (tracker E2-0).

## Setting it up (phase-2 spike, tracker E2-2)
- **Plain Node works today**: `node --test --experimental-test-coverage tests/unit` runs (review-3-dev executed it); `c8` is on the owner's pre-approved list (read the package in a scratch folder and pin the version first).
- **Handler and DB tests**: better-sqlite3 13 loads in plain Node (verified 2026-12-29); they run inside Electron only because `db.js` calls `require('electron').app.getPath(...)` at load. The first slice of the test-suite phase opens the DB by path, after which these tests run under plain `node --test` with coverage, and the Electron-process coverage spike is not needed. `db.js` is startup code: protect it with the startup guard tests.
- **React pages**: there is no component test harness (no jsdom, Testing Library or Vitest dependency; the UI is checked by focus-sensitive Electron window scripts). A page shrink is **blocked** until one exists. Candidate: Vitest with Testing Library and jsdom reusing the Vite config, with `window.api` stubbed on a temp DB; a new install the owner must approve, or Playwright (pre-approved if the spike works). Until then, renderer coverage is "not measured".

## Break it once
For a rule that protects money or data: (1) write the test and see it pass; (2) break the rule in the code (remove the check, flip the comparison); (3) see the test fail with the expected message; (4) restore the code. Record the failing output in `qa-results.md`. The hook tests already do this for harness rules; do the same for app invariants (decimal refusal, linked-entry guards, ledger identity, status function, frozen migrations).

## Stryker (mutation testing)
Stryker mutates the source and reruns tests; a surviving mutant means a missing or weak test. Its docs list runners for Jest, Mocha, Jasmine, Karma, Tap, Vitest and a generic `command` runner (default `npm test`, judged by exit code). The tap-runner page says TAP output can come from node-tap or the built-in Node test runner, but a test is a whole file run in its own process, so it is coarse; the command runner is the fallback (review-3-dev F11; check the pinned Node version's TAP reporter and verify in a scratch folder before promising it). The `mutate` option limits it to chosen files (for example `shared/invoiceTotals.js`, `shared/ledgerGuards.js`), which is the only sensible scope. Do not chase 100%: Microsoft's guidance is to focus on high-risk code and mark equivalent mutants as ignored. Not a pre-approved install: ask first.
