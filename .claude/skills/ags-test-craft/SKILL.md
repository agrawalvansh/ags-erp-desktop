---
name: ags-test-craft
description: Rules for writing tests that survive refactoring in AGS ERP - behaviour not structure, the lowest level that can see it, no overlapping tests, real temporary DB instead of mocks, fake clock, characterization tests before a shrink, coverage as a signal, break-it-once for money and ledger rules. Use when planning or writing tests, deciding REUSE/EDIT/EXTEND/CREATE/RETIRE, building the test suite or its coverage, or reviewing tests.
---

# Test craft: few tests, strong tests, stable tests

The suite is one stable, feature-organised project suite (`ags-test-plan` decides reuse, edit, extend, create or retire per criterion). This pack says what a *good* test is here. Tests are what make it safe to shrink code, so a weak or over-specified test costs twice.

## Rules that must survive (read first)
1. **Test behaviour, not structure.** Ask "given these inputs, is the result this?", not "which helper was called". Why: a refactor that keeps behaviour must rarely force a test edit; if it does, the test was tied to the structure.
2. **One behaviour, one level, one test.** Assert each behaviour at the lowest level that can observe it (pure rule: `tests/unit`; handler and DB: `tests/integration`; real window: only what nothing lower can see). Why: overlapping tests multiply the edit cost and hide which one matters.
3. **Real boundaries, few mocks.** Use a real temporary SQLite DB for handlers (today they run inside Electron only because `db.js` asks Electron for its folder; once it opens a path they can run under plain Node). Mock only what is truly external or non-deterministic: network, clock, OS printer, notifications. Never mock an internal collaborator. Why: every mock removes confidence in the real interaction.
4. **Deterministic.** Fake clock, temporary DB, no network, no order dependence. A flaky test is a defect: re-run it alone once, log it in `.delivery/flakes.md`, then fix the cause; never retry-until-green.
5. **Bug first at the lowest level.** A bug found by a window test gets a unit or integration reproducer first, then the fix; the window test stays only if nothing lower can show the failure.
6. **Pin before you shrink.** Before any behaviour-preserving refactor write characterization tests for the area, run them on untouched code, then prove they bite (change one line, see one fail). See `references/characterization-and-shrink.md`.
7. **Safety rules are broken once on purpose.** For money, ledger identity, linked-entry guards, status and migration rules: after the test passes, break the rule in the code, see the test fail, restore. Record it in the QA results. This replaces guessing whether the test has teeth.
8. **Coverage is a signal.** Measure first, set a floor second: report the baseline per file (`c8` or Node's built-in coverage), then the owner sets one "do not go down" floor; per-area targets only once numbers exist. Aim for every behaviour, invariant and error path traced to a test. Fowler: upper 80s-90s with thoughtful testing, suspicious of 100%; a target can be gamed. Where coverage cannot be measured yet (React pages, Electron windows) say "not measured" and keep the list of pinned behaviours.
9. **Name and place by feature.** `tests/<level>/<feature>-<behaviour>.test`, test names say condition and outcome ("refuses a decimal payment amount"). No ticket-numbered files. One condition per test.
10. **Window suites are for critical journeys only** (create an invoice, record a payment, convert a quick sale). They are slow and focus-sensitive; run them last and do not touch the keyboard or mouse.

## Decision table for the tester hat
| Situation | Do |
|---|---|
| Criterion already pinned and adequate | REUSE, cite the test |
| Pinned but weak or overlapping | EDIT in place (keep file and name) |
| Partly pinned | EXTEND the same file |
| Not pinned | CREATE in the feature's file; lowest level that sees it |
| Duplicate or obsolete | RETIRE with the reason and what covers it now |

## Checklist for the reviewer (pass or fail with evidence)
- [ ] Each criterion maps to a test at the lowest sufficient level; no two tests assert the same behaviour
- [ ] No assertion on call order, private helpers or implementation details
- [ ] Real temp DB for handler tests; mocks only at external boundaries
- [ ] Time is fixed, no network, no ordering dependence; any flake logged
- [ ] For a shrink: characterization tests ran green on untouched code and one deliberate break made one fail
- [ ] Each safety rule touched was broken once and the failing output recorded
- [ ] Coverage reported per changed file (or "not measured" stated); no test added only to raise a number
- [ ] File and test names follow the feature layout; no ticket-named files

## References
- `references/characterization-and-shrink.md` - read before pinning behaviour for a refactor.
- `references/levels-and-overlap.md` - read when choosing the level or retiring overlapping tests.
- `references/determinism-and-flakes.md` - read when a test depends on time, files, focus or order.
- `references/coverage-and-break-it-once.md` - read when setting up `c8`, a coverage report or mutation checks.

Sources and how far each was verified: `docs/harness/research.md`. The file layout and rule 7 are this project's judgement.
