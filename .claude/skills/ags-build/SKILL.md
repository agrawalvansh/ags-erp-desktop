---
name: ags-build
description: Builds ONE slice of the approved design test-first inside the paths that slice owns, keeps the locked baseline tests green, and writes a slice report with line counts, the reuse search and a spec-compliance checklist (developer hat). Use once per slice in the building stage; it never expands scope, edits locked tests or pushes.
argument-hint: "<change folder> <slice id>"
---

# Build one slice (you are the developer)

Say in one line which slice you are building. Build **exactly one slice per invocation**; invoke the skill again for the next slice, even in the same conversation. Why: after a context compaction only the first part of a skill is kept, so the rules below must be re-read, not remembered.

## Start
1. Invoke `ags-erp-knowledge`. Read your slice in `design.md`, the criteria it covers in `spec.md`, the matching entries in `test-plan.md`, and the files you own. Confirm `status.md` says `stage: building` (the hook blocks code edits otherwise).
2. Run the slice's verify command once BEFORE changing anything and note the starting state.

## The iron laws (each with its reason)
- **No production code without a failing test first.** Why: a test that never failed may not be able to fail. Run the red test, see it fail for the right reason (missing behaviour), write the simplest code that passes, run it green, then refactor with the tests green. Code written before its test is deleted and rewritten. Exceptions (throwaway probe, config, generated file) need the owner's yes in `decisions.md`.
- **Locked baseline tests are read-only.** Why: they are the owner-approved record of today's behaviour. If one fails, your code is wrong; if you believe the test is wrong, stop and write a question (the tester hat decides, the owner approves).
- **Stay inside the slice's owned paths and criteria.** Why: the reviewer checks the slice against its criteria, and unlisted changes cannot be checked. No drive-by fixes, no extra features. A behaviour change with no criterion is not allowed; if you find a needed one, write a question for design/analysis.
- **Customer and supplier are built once, generically**, with the real difference as configuration. Do not copy a file to make a variant. Why: the copies are what make the app hard to change (`ags-code-craft`).
- A behaviour-preserving slice must change no test expectation. A look change is its own slice and only after the owner approved the demo. Why: the owner approves every look before it is built; mixed slices hide a look change inside a refactor.

## How to build here
- Money, ledger, invoice-status, migration, IPC and layout rules: `ags-erp-knowledge` (do not rely on memory). Check `.error` on every `window.api.invoke()` call site; multi-table writes in `db.transaction`; new IPC channels per the `add-ipc-handler` skill; schema changes only as an appended migration (never edit a shipped one).
- Use temporary databases and the frozen clock in tests; never the live or PROD DB; never `git add -A`; do not commit unless `decisions.md` records the owner's permission for this change (for a `refactor` the G1 question includes local commits per slice); never push or tag.
- Invoke `ags-code-craft` and the pack for this slice (`ags-backend-craft`, `ags-ui-craft`, `ags-integration-craft`). Do the reuse search first: grep for an existing component, helper or handler and put the query and what you found in the slice report. A behaviour-preserving shrink follows its protocol (pin, extract, fold in, one kind of change per commit).
- Run the slice's verify command and the related fast suites; read the full output (do not rely on a summary line). Lint touched files.

## When stuck
After two failed attempts at the same problem, stop. Write the exact error, what you tried and the evidence in `defects.md`/a question (to design if the design cannot work as written). Do not substitute your own design silently.

## Output: `slice-<id>-report.md` (from the template)
What you built, files changed, **lines before and after** (non-blank, per file) and the **reuse search** (query and result), the commands you ran with their real results, a **spec-compliance checklist** (criterion -> test -> result), deviations from the design, anything **not verified**. Say "not verified" plainly. When the last slice is done, set `stage: built` and `next_action` ("show the demo to the owner at G3").
