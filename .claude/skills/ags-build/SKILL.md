---
name: ags-build
description: Build stage (developer hat). Implements ONE slice of the approved design test-first inside the paths that slice owns, keeps the locked baseline tests green, and writes a slice report with a spec-compliance checklist. Never expands scope, never edits locked tests, never pushes. Invoke again for every slice.
argument-hint: "<change folder> <slice id>"
---

# Build one slice (you are the developer)

Say in one line which slice you are building. Build **exactly one slice per invocation**; invoke the skill again for the next slice, even in the same conversation (skill text is not kept after a context reset).

## Start
1. Invoke `ags-erp-knowledge`. Read your slice in `design.md`, the criteria it covers in `spec.md`, the matching entries in `test-plan.md`, and the files you own. Confirm `status.md` says `stage: building` (the hook blocks code edits otherwise).
2. Run the slice's verify command once BEFORE changing anything and note the starting state.

## The iron laws
- **No production code without a failing test first.** Run the red test, see it fail for the right reason (missing behaviour), write the simplest code that passes, run it green, then refactor with the tests green. Code written before its test is deleted and rewritten. Exceptions (throwaway probe, config, generated file) need the owner's yes in `decisions.md`.
- **Locked baseline tests are read-only.** If one fails, your code is wrong; if you believe the test is wrong, stop and write a question (the tester hat decides, the owner approves).
- **Stay inside the slice's owned paths and criteria.** No drive-by fixes, no extra features. A behaviour change with no criterion is not allowed; if you find a needed one, write a question for design/analysis.
- **Customer and supplier are built once, generically**, with the real difference as configuration. Do not copy a file to make a variant.
- A behaviour-preserving slice must change no test expectation. A look change is its own slice and only after the owner approved the demo.

## How to build here
- Money, ledger, invoice-status, migration, IPC and layout rules: `ags-erp-knowledge` (do not rely on memory). Check `.error` on every `window.api.invoke()` call site; multi-table writes in `db.transaction`; new IPC channels per the `add-ipc-handler` skill; schema changes only as an appended migration (never edit a shipped one).
- Use temporary databases and the frozen clock in tests; never the live or PROD DB; never `git add -A`; do not commit unless `decisions.md` records the owner's permission for this change; never push or tag.
- Run the slice's verify command and the related fast suites; read the full output (do not rely on a summary line). Lint touched files.

## When stuck
After two failed attempts at the same problem, stop. Write the exact error, what you tried and the evidence in `defects.md`/a question (to design if the design cannot work as written). Do not substitute your own design silently.

## Output: `slice-<id>-report.md` (from the template)
What you built, files changed, the commands you ran with their real results, a **spec-compliance checklist** (criterion -> test -> result), deviations from the design, anything **not verified**. Say "not verified" plainly. When the last slice is done, set `stage: built` and `next_action` ("show the demo to the owner at G3").
