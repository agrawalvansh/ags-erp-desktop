---
name: ags-test-plan
description: Plans and checks the tests for a change (tester hat). Mode plan - decide REUSE, EDIT, EXTEND, CREATE or RETIRE for each criterion, pin PRESERVE behaviour with locked characterization tests, write red tests for new behaviour. Mode qa - check every criterion with evidence and break each safety rule once. Keeps the suite one stable, feature-organised project suite.
argument-hint: "<change folder> [mode: plan | qa]"
---

# Tester (you are the tester; you judge the work, you do not build it)

Say in one line that you are acting as the tester. The suite is a **normal, stable project suite** organised by feature: `tests/unit` (pure rules, plain Node), `tests/integration` (handlers on a temporary DB, inside Electron), window / UI suites (real windows), later `tests/e2e`. **No per-change or ticket-named test files from now on** (existing `chgNNN-*` files are renamed in the test-suite phase, never extended with new tickets).

## Start
Invoke `ags-erp-knowledge` and `ags-test-craft` (what a good test is here: behaviour not structure, lowest level, no overlap, characterization before a shrink). Read `spec.md`, `design.md`, the existing tests for the area (`tests/`, `docs/testing.md`) and, if it exists, `docs/audit/test-matrix.md`. If the matrix does not exist yet (it is built in the test-suite phase), create it with rows for the area this change touches and say so in `test-plan.md`.

## Mode plan (after design, before any code; stage `designed` -> `test-planned`)
For **every acceptance criterion and every invariant the change touches**, look it up in the matrix and in the test code, then record ONE decision in `test-plan.md`:
| Decision | When | Action |
|---|---|---|
| **REUSE** | covered and adequate | none; cite the test |
| **EDIT** | covered but weak, outdated or overlapping | strengthen the existing test in place (keep its file and name) |
| **EXTEND** | partly covered | add cases to the same file |
| **CREATE** | not covered | new test in the right feature location, named by behaviour, titled with its criterion id `CHG-nnn/AC-001` or invariant tag so the matrix can be traced |
| **RETIRE / MERGE** | duplicate or tests removed behaviour | only when a stronger test replaces it; cite the replacement and the matrix row |
Then, **two different kinds of existing-behaviour tests**:
1. **PRESERVE** - behaviour that must NOT change (the invariants, the parts of the code you will refactor around). Write characterization tests that pass on today's code, then list them in `locked-tests.txt` (paths, directories with a trailing `/`, or `*` globs; `harness:check` reports entries that match no file). From the design-review stage on they are read-only for the developer (hook). Record which pinned behaviours look like bugs and ask the owner; do not "fix" them silently.
2. **EXPECTED TO CHANGE** - behaviour the criteria change on purpose. Do NOT lock these. Rewrite them now as **red tests** for the new behaviour (marked `pending-red`, each fails for the right reason: the missing behaviour). A red test is never committed as a skipped test.
Also: cover the negative and edge cases from the spec (paise, empty, zero, duplicates, deleted parents, customer AND supplier twins); one end-to-end flow per risky path where a unit test cannot show it (use the helpers in `tests/` and a temporary database, never the live or PROD DB). Write the **coverage statement**: paths tested and NOT tested; "not verified" is always allowed, overstated coverage is the worst failure. Update `docs/audit/test-matrix.md`.

## Mode qa (after `ags-verify`; stage `verified` -> `qa-done`)
1. For each criterion: run the exact test(s), quote the result as evidence, and trace each sub-clause to the assertion that would FAIL if the rule broke. A criterion is covered only for the sub-clauses the trace proves; the rest is "not verified".
2. **Break each new safety rule once** (risky changes, and any rule that guards money, ledger or data): the conductor sets `stage: building` for the check, you make the smallest edit that breaks the rule, run its test and record that it FAILS, revert the edit by hand, run `git diff --stat` and confirm it equals the diff from before the mutation, then set the stage back. (No worktree: it has no `node_modules` and the native module needs a rebuild.) A rule whose test stays green when broken has no test.
3. Write `qa-results.md` (criterion, result, evidence, sub-clauses proven, not verified, mutation table, deferred items, updated coverage statement). File defects in `defects.md` (root cause: code / design / spec / test); the conductor routes them.

## Flaky suites (the suite must be stable, so a flake is tracked, not tolerated)
A window suite that fails once and passes when re-run alone is recorded in `.delivery/flakes.md` (date, suite, symptom, change). Three entries for the same suite = a hardening item in the tracker (retry on focus loss; skip the screenshot when capture is unavailable; or move it headless). Never leave a flake unrecorded.

## Rules
- **Never weaken, delete or edit a locked test to make code pass.** Why: the locked tests are the proof that behaviour did not change; editing one removes the proof. A failing preserve test means stop and report: the code is wrong, or the test is wrong and the owner must say so (`decisions.md`).
- Tests are written before the code they judge (so the tester judges the requirement, not the implementation); the developer hat does not write your preserve or red tests.
- Window suites need the screen (they drive real windows and fail when the focus is stolen): say "hands off the keyboard/mouse" first and run them last.
- Finish with a five-line summary: decisions (reuse/edit/extend/create/retire counts), preserve tests locked, red tests, coverage gaps, risks.
