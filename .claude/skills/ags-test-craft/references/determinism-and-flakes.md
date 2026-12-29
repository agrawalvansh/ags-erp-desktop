# Determinism and flakes

Contents: sources of non-determinism here · fixes · flake policy · window suites

Partly from Fowler (UI-driven tests are brittle and slow; an in-memory DB differs from production); fake clock, temp DB and the flake policy are this project's practice (not in the pages read).

## Sources and fixes
| Source | Fix |
|---|---|
| Today's date (overdue, due dates, daily jobs) | inject or freeze the clock; never rely on the real day |
| Document numbers and counters | start every test from a fresh temp DB; assert relative to the seeded counter |
| Shared DB file | each test creates its own temporary DB and deletes it; never the live or PROD file |
| Network (Marathi transliteration) | not called in tests; stub the single boundary function |
| Printer, notifications, OS dialogs | replace the boundary function; assert what would have been sent |
| Order dependence | every test builds its own data; no test reads another's rows |
| Window focus and screen capture | hands off keyboard and mouse; run window suites last, alone |

## Flake policy
1. A failure in a window or integration suite: re-run that one suite alone once.
2. Green on re-run: log a row in `.delivery/flakes.md` (suite, symptom, date) and open a task to fix the cause. Two rows for the same suite means fix before the next change.
3. Red again: it is real. Never retry until green, never widen a timeout to hide it.

## Window suites
Keep them for critical journeys; assert on stable text and roles, not pixel positions or timing sleeps; wait for a condition, not a fixed delay.
