# .delivery - the working folder of the AGS harness

Everything a change produces lives here, so work survives a break or a `/clear`. Start with `docs/harness/README.md` for the full guide.

- `changes/CHG-nnn/` - one folder per change: `request.md`, `spec.md`, `uat.md`, `design.md`, `demo/`, `test-plan.md`, `locked-tests.txt`, `slice-n-report.md`, `verify-report.md`, `qa-results.md`, `review-*.md`, `ac-trace.md`, `feedback.md`, `decisions.md`, `defects.md`, `handoff.md`, and `status.md` (front matter = stage, waiting_for, next action). Small changes use fewer files.
- `ACTIVE` - one line, the id of the ONE active change (written by the conductor; emptied at close). Hooks follow it.
- `templates/` - the blank versions the conductor copies into a new change.
- `skill-feedback.md` - gaps found in the harness while working (`ags-improve` turns them into patches).
- `learnings.md` - lessons about the app and the process. `flakes.md` - flaky test log.
- `MAINTENANCE` - (git-ignored, local) one line with today's date: the owner allowed harness maintenance today, so edits to hook files do not ask at every edit. Expires at midnight; delete it when the work is done.

Rule: no application code or test is edited unless a change is open and at the right stage, with the owner's approval recorded (hook `guard-protected-files`). Docs, skills, agents and this folder are always editable; the hook files and `settings.json` ask the owner.
