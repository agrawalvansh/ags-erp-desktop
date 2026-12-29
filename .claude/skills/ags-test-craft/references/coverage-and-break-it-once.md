# Coverage and "break it once"

Contents: what coverage tells you · reporting · setting up c8 (phase-2 spike) · break it once · Stryker

## What coverage tells you (Fowler, TestCoverage, full text)
It shows which code no test touches. It does not show how good the tests are: a test with no assertion still covers lines. A target is easy to game. Fowler expects the upper 80s to 90s from thoughtful testing and is suspicious of 100%. Too many tests show up as simple changes causing long test edits, usually from duplication.

## How this project uses it
- Report `c8` coverage per file for every file a change touches; record before and after in the slice report.
- The shrink gate (`ags-code-craft` rule 10): the area's behaviours are pinned and its coverage recorded before code moves.
- Use the report to find unpinned code, then write a behaviour test; never write a test only to raise a number.
- Targets are set per area at G1 (judgement): high on `shared/`, `ipcHandlers.js`, `db.js`; lower where only window tests can reach.

## Setting it up (the phase-2 spike, tracker E2-2)
Plain-Node unit tests: `c8 node --test ...` (c8 is on the owner's pre-approved install list; read the package in a scratch folder and pin the version first). Handler tests run inside Electron: the spike must check whether `c8` can collect from the Electron process (`NODE_V8_COVERAGE`) and merge reports. Renderer code (React) needs the Vite build with coverage or Playwright; unverified, so say "not measured" until the spike proves it.

## Break it once
For a rule that protects money or data: (1) write the test and see it pass; (2) break the rule in the code (remove the check, flip the comparison); (3) see the test fail with the expected message; (4) restore the code. Record the failing output in `qa-results.md`. The hook tests already do this for harness rules; do the same for app invariants (decimal refusal, linked-entry guards, ledger identity, status function, frozen migrations).

## Stryker (mutation testing)
Stryker mutates the source and reruns tests; a surviving mutant means a missing or weak test. Its docs list runners for Jest, Mocha, Jasmine, Karma, Tap, Vitest and a generic `command` runner (default `npm test`, judged by exit code); they do **not** mention `node:test`, so it would use the command runner without coverage-based speed-up (inference; verify in a scratch folder before promising it). The `mutate` option limits it to chosen files (for example `shared/invoiceTotals.js`, `shared/ledgerGuards.js`), which is the only sensible scope. Do not chase 100%: Microsoft's guidance is to focus on high-risk code and mark equivalent mutants as ignored. Not a pre-approved install: ask first.
