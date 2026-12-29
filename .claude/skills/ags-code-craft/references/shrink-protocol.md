# Shrink protocol (behaviour-preserving)

Contents: when to use · prerequisites · the steps · worked example (customer and supplier orders) · when to stop · what to report · pitfalls

## When to use
A change whose purpose is "same behaviour, less code": merging customer and supplier variants, replacing hand-written tables or modals by one shared piece, splitting a huge file, turning many near-identical handlers into a table. It is a `refactor` change in the harness: its acceptance criteria say "no observable behaviour changes" and the locked tests are the proof.

## Prerequisites (do not start without them)
1. The area's behaviour is pinned by tests that pass today (`PRESERVE` list in the test plan). If not, the first slice of the change writes them (characterization tests, see `ags-test-craft`).
2. Coverage (`c8`) or, until it is set up, a written list of the behaviours pinned is recorded in the change.
3. The owner approved any visible change separately: a shrink that also changes the look is two changes.

## Steps
1. **Measure.** For each file: total lines, non-blank lines. For a pair of copies: identical lines versus different lines (a line diff is enough). Write the target in the spec (for example "one component, under N lines, same tests"). A target of "as small as possible" is not a target.
2. **Pin behaviour.** Drive both copies through their real inputs including error and edge paths: what is rendered, what is written, which messages show. Cover each of the few differences explicitly. Run on untouched code: all green. If the behaviour is surprising, keep the test and record the surprise as a question (it may be a bug; it is also the specification until the owner decides).
3. **Prove the tests have teeth.** Change one line inside the duplicated block, see a test fail, revert. If nothing fails, the pinning is not good enough; go back to step 2.
4. **Extract the identical core verbatim.** Move it into one place; both callers use it; no logic edits in this step. Tests green. Commit.
5. **Fold in the differences, one at a time.** Each becomes one explicit parameter, small configuration object or data table with a default that reproduces the old behaviour. Tests green. Commit each. If a parameter starts to need `if` branches inside the shared code, stop: that is the wrong abstraction for this difference. Inline it back into the two callers and keep the difference there.
6. **Delete dead code last**, only with evidence it is unreachable (search, coverage, or a failing build after removal).
7. **Keep each commit to one kind of change.** Moving, parameterizing, deleting and renaming are separate commits; no feature work, no look change.

## Worked example (shape only; numbers are from the 2026-12-28 measurement)
`AddCustomerOrder.jsx` (~828 lines) and `AddSupplierOrder.jsx` (~825 lines) are about 95% identical. Plan: pin both with tests that create, edit and delete an order and check the advance-payment ledger entry, the document number (`O-C-n` / `O-S-n`) and the print output. Extract the shared form as one component. The real differences (party list, number prefix, the advance-payment Jama link for customers, labels) each become one entry in a small config object. Result to report: two files replaced by one component plus two thin wrappers (or one route with a `party` setting), line counts before and after, test list unchanged.

## When to stop
- tests are green and their intent is unchanged, and
- what remains different is a real business rule, not an accident of copy-paste, and
- the target is met, **or** the next step needs a new flag or conditional, **or** readability would drop.
Stopping early is a valid result; say what was left and why.

## What to report (slice report)
Lines before and after (non-blank) per file and in total, what was extracted and where it lives, tests run with counts and results, coverage before and after if measured, what was deliberately left duplicated.

## Pitfalls seen in agent refactoring (arXiv 2511.04824, medium confidence)
Refactoring tangled into unrelated commits; many cosmetic edits (renames, type tweaks) with little structural gain; no check that behaviour was preserved. The steps above answer each: one kind of change, a measured target, tests first. Also: a shared piece with a growing list of `mode` flags is the wrong abstraction (Metz); the order "tests, intent, no duplication, fewest elements" (Beck) settles disagreements.
