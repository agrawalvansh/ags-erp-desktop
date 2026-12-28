---
name: ags-close
description: Closing stage. Verifies the definition of done, writes the handoff, updates docs, the test matrix and the tracker, records metrics and lessons, triages harness feedback, and closes the change. Use after the owner accepts the change (gate G4).
argument-hint: "<change folder>"
---

# Close a change

1. **Definition of done** - every box must be true, otherwise list what is missing and stop:
   - every acceptance criterion has a result + evidence in `qa-results.md`; `verify-report.md` is green and fresh (after the last code change); `review-final.md` verdict is `pass` or every finding is fixed and confirmed (`review-verify`), none left `fixed`-but-unconfirmed;
   - owner accepted at G4 (logged in `decisions.md`); the owner-check list for this change is in `docs/testing.md`;
   - no locked test was edited without a recorded decision; no secret, debug leftover or stray file in the diff (`git status`, `git diff --stat`).
2. **Handoff**: write `handoff.md` from the template: what changed (files, channels, screens, migrations), what was deliberately not changed, how to roll back, owner checks still pending, known limits.
3. **Docs**: tick or update the items in `docs/To-Do.md` (keep its numbering), `docs/features.md`, `docs/design.md` (look decisions), `docs/migrations.md` (if schema), `docs/testing.md` (owner checks), and `docs/audit/test-matrix.md` (final state of every row this change touched).
4. **Tracker** (`docs/TRACKER.md`): set the rows to `Done` with the commit/PR, add the Approvals-log entries, clear the inbox items you handled, update the dashboard and release board.
5. **Metrics** in `status.md`: reviewer runs, fix cycles by root cause, owner questions (and how many a default could have answered), context resets, tokens/time if known, slices.
6. **Lessons**: anything surprising (a gotcha in the code, a wrong assumption, a place the owner was needed) goes to `.delivery/learnings.md` with the date; generic ones also as a proposed rule for `ags-erp-knowledge`.
7. **Harness feedback triage**: read `.delivery/skill-feedback.md`; for each open entry from this change confirm it is a real gap, mark it `triaged`, and write the proposed patch under it. Do not edit harness files here: `ags-improve` does that.
8. **Commit**: propose the commit message(s) and the exact file list (never `git add -A`; skip `.claude/.me/`, local settings, `docs/erp-PROD.db`). Commit only if the owner said yes; push or open a PR only on a direct instruction. No tags.
9. Set `stage: closed`, `waiting_for: none`, `next_action: "none"`.
