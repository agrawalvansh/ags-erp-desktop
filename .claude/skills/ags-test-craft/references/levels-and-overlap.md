# Levels and overlap

Contents: the levels here · where each behaviour goes · avoiding overlap · retiring tests · pyramid vs trophy

Sources: Fowler "Practical Test Pyramid" (partly summarised by the fetch tool) and "TestPyramid"; Kent C. Dodds "Testing Trophy". The mapping to this repo is judgement.

## Levels in this repo
| Level | Where / how | Sees | Cost |
|---|---|---|---|
| Unit | `tests/unit`, plain Node (`npm test`) | pure rules in `shared/` and `src/utils/` (money, status, formatting, parsers) | cheap |
| Integration | `tests/integration`, on a temp DB (inside Electron today, see `commands.md`) | handlers + SQL + triggers + migrations | medium (the slowest suite is minutes) |
| Window | real Electron windows | what only a real screen shows: focus, layout freeze, dialogs, print | slow, focus-sensitive |
| Packaged smoke | `dist-smoke`, `smoke:packaged` | the built app starts and opens its DB | slow, few |

## Where a behaviour goes
Put the assertion at the lowest level that can see it. A money rule is a unit test on `shared/invoiceTotals.js`; the same rule *through* `invoices:create` is one integration test of the wiring, not a second copy of every case. A screen test checks the user's journey once, not each rule again. Fowler: higher-level tests cover what lower levels cannot; write integration tests where data is serialised (DB, IPC, files).

## Avoid overlap
Before CREATE, search the matrix and the test code for the behaviour. If a lower-level test already asserts it, the new test must assert something new (the wiring, an error path, a different input class). Group by feature and behaviour; Fowler's "one test class per production class" rule yields to feature layout here, but "assert public behaviour only" stays.

## Retiring
A test is retired only with: the behaviour it covered, the test that covers it now, and the reason (duplicate, obsolete, merged). Record it in the test matrix. Never delete a failing test to get green.

## Pyramid or trophy?
They disagree on proportion (many unit tests vs mostly integration). Kent C. Dodds says the percentage debate matters less than confidence per cost. For this app: the DB and handler layer is where bugs hurt money, so integration tests on a real temp DB carry most of the confidence; unit tests pin the pure rules; window tests stay few.
