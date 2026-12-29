# Shrink protocol (behaviour-preserving)

Contents: when to use · prerequisites · the steps · worked example (customer and supplier orders) · when to stop · what to report · pitfalls

## When to use
A change whose purpose is "same behaviour, less code": merging customer and supplier variants, replacing hand-written tables or modals by one shared piece, splitting a huge file, turning many near-identical handlers into a table. It is a `refactor` change in the harness: its acceptance criteria say "no observable behaviour changes" and the locked tests are the proof.

## Prerequisites (do not start without them)
1. The area's behaviour is pinned by tests that pass today (`PRESERVE` list in the test plan). If not, the first slice of the change writes them (characterization tests, see `ags-test-craft`). **A React page cannot be pinned today** (the repo has no component test harness; UI checks are focus-sensitive Electron window scripts): a page shrink is blocked until one exists. Handler and `shared/` shrinks can start now.
2. Coverage (`c8`) or, until it is set up, a written list of the behaviours pinned is recorded in the change.
3. The owner approved any visible change separately: a shrink that also changes the look is two changes.

## Steps
1. **Measure.** For each file: total lines, non-blank lines. For a pair of copies: identical lines versus different lines (a line diff is enough). Write the target in the spec (for example "one component, under N lines, same tests"). A target of "as small as possible" is not a target.
2. **Pin behaviour.** Drive both copies through their real inputs including error and edge paths: what is rendered, what is written, which messages show. Cover each of the few differences explicitly. Run on untouched code: all green. If the behaviour is surprising, keep the test and record the surprise as a question (it may be a bug; it is also the specification until the owner decides).
3. **Prove the tests have teeth.** Break the duplicated block in a few distinct ways (flip a comparison, drop a field, skip a write), see a test fail each time, revert. For money or ledger code run a mutation pass over the file (`ags-test-craft`, coverage reference). If a break goes unnoticed, the pinning is not good enough; go back to step 2.
4. **Extract the identical core verbatim.** Move it into one place; both callers use it; no logic edits in this step. Tests green. Commit.
5. **Fold in the differences, one at a time.** A difference of *data* (labels, a number prefix, a list source) becomes one explicit parameter, small configuration object or data table with a default that reproduces the old behaviour. A difference of *behaviour* (the customer advance-payment Jama link, a different validation) is a code path: keep it in a thin per-party wrapper. Tests green. Record a checkpoint per fold (a commit where the owner allowed local commits, otherwise a line in the slice report). If a parameter starts to need `if` branches inside the shared code, stop: that is the wrong abstraction for this difference. Inline it back into the two callers and keep the difference there.
6. **Delete dead code last**, only with evidence it is unreachable (search, coverage, or a failing build after removal).
7. **Keep each slice (and commit, where allowed) to one kind of change.** Moving, parameterizing, deleting and renaming are separate; no feature work, no look change. Commit policy: for a `refactor` the G1 question includes "may I commit locally per slice (never push)?"; the answer is written in `decisions.md`. Without it, one commit is proposed at G4.

## Worked example (shape only; numbers are from the 2026-12-28 measurement)
`AddCustomerOrder.jsx` (~760 non-blank lines) and `AddSupplierOrder.jsx` (~757) share about 80% of their lines (the order handlers about 95%, per the 2026-12-27 audit). Plan: pin both with tests that create, edit and delete an order and check the advance-payment ledger entry, the document number (`O-C-n` / `O-S-n`) and the print output. Extract the shared form as one component. The real differences (party list, number prefix, the advance-payment Jama link for customers, labels) each become one entry in a small config object. Result to report: two files replaced by one component plus two thin wrappers (or one route with a `party` setting), line counts before and after, test list unchanged.

## When to stop
- tests are green and their intent is unchanged, and
- what remains different is a real business rule, not an accident of copy-paste, and
- the target is met, **or** the next step needs a new flag or conditional, **or** readability would drop.
Stopping early is a valid result; say what was left and why.

## What to report (slice report)
The rows of the slice report: lines before and after (non-blank) per file and in total (use `node .claude/skills/ags-code-craft/scripts/size-report.js`), flags and party branches added to shared code, what was extracted and where it lives, tests run with counts and results, coverage before and after if measured, the reuse search, what was deliberately left duplicated.

## Pitfalls seen in agent refactoring
The arXiv study 2511.04824 (abstract read; the body not verified) reports that agents favour low-level edits such as variable renames and type changes and show small, significant quality gains. Practitioner reports add refactoring tangled into unrelated commits and no check that behaviour was preserved (medium-low confidence). The steps above answer these: one kind of change, a measured target, tests first. Also: a shared piece with a growing list of `mode` flags is the wrong abstraction (Metz); the order "tests, intent, no duplication, fewest elements" (Beck) settles disagreements.
