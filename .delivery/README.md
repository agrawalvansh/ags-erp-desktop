# .delivery - the working folder of the AGS harness

Everything a change produces lives here, so work survives a break or a `/clear`. Start with `docs/harness/README.md` for the full guide.

- `changes/CHG-nnn/` - one folder per change: `request.md`, `spec.md`, `design.md`, `demo/`, `test-plan.md`, `locked-tests.txt`, `slice-n-report.md`, `verify-report.md`, `qa-results.md`, `review-*.md`, `ac-trace.md`, `feedback.md`, `decisions.md`, `defects.md`, `handoff.md`, and `status.md` (the front matter says the stage and the next action).
- `templates/` - the blank versions the conductor copies into a new change.
- `skill-feedback.md` - gaps found in the harness while working (the `ags-improve` skill turns them into patches).
- `learnings.md` - lessons about the app and the process.

Rule: no application code or test is edited unless a change is open and at the right stage (hook `guard-protected-files`). Docs, `.claude/` and this folder are always editable.
