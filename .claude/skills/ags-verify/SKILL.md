---
name: ags-verify
description: Verification stage run by the conductor itself (not the developer hat). Runs every relevant check fresh, reads the full output, and records real results with exit codes in verify-report.md. No claim of "done", "passing" or "fixed" is allowed without this evidence.
argument-hint: "<change folder>"
---

# Verify (fresh evidence, run by the conductor)

The rule: **no completion claim without fresh verification evidence.** An agent's success report, a lint pass or "it should work" proves nothing. You run the commands yourself, in full, after the last code change, and read the whole output and exit code.

## Commands (from `ags-erp-knowledge/references/commands.md`; when `npm run verify` exists, use it instead of the list)
Run in this order and record each: `npm test` (unit) -> `npm run lint` (0 errors) -> `npm run lint:a11y` -> `npx vite build` -> the integration suites the change touches (`npm run test:integration:<name>`; all of them for a risky change) -> `npm run test:harness` when the harness changed -> **window suites last** (`sidebar`, `ledger-layout`, `date-input`, `dialog-focus`, `paper-dialog` and any UI suite the change touches). Before the window suites tell the owner: "hands off keyboard and mouse for about two minutes". A failing window suite is re-run alone once; if it passes, record it as a known flake (screen/focus), not as green-by-default.
Risky changes also: the migration rehearsal on a COPY of the real data (`docs/migrations.md`, `npm run report:prod-readiness` with `COMPARE_DB` -> 0 FAIL).
Before a build for the owner: `npm run test:integration:dist-smoke`, and `npm run smoke:packaged` (needs the packaged build).

## Record: `verify-report.md`
Date/time, the commit or `git diff --stat` it ran against, and a table: command | exit code | counts (tests/pass/fail) | notes. Quote the real summary lines. Mark what was **not run** and why. If anything fails: stop, set `stage: building`, and route the failure (code -> `ags-build`); never edit a test to turn it green.

## After a green run
Set `stage: verified`, `next_action: "invoke ags-test-plan mode qa"`. Do not skip QA: green tests prove only what they check.
