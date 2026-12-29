# Dry run of the hooks (v1.0.0, 2026-12-28)

What this is: the four hooks were run against the **real repository** with a temporary fake change (`CHG-999`, created and removed by the script) at every stage, to confirm they block and allow exactly what `hooks.md` says. `allow` = the edit goes through, `BLOCK` = refused with a reason, `ASK` = you are asked first. No application file was changed. The script is a one-off (kept in the session scratch folder); the permanent proof is `npm run test:harness`.

Limits: this exercises the hook scripts, not the Claude Code wiring in `.claude/settings.json`; that is confirmed by the session-start message in a new session.

## guard-protected-files by stage
| probe \ stage | intake | analyzed | designed | test-planned | design-reviewed | building | built | verified | qa-done | final-reviewed | closed |
|---|---|---|---|---|---|---|---|---|---|---|---|
| code: src/App.jsx | BLOCK | BLOCK | BLOCK | BLOCK | BLOCK | allow | BLOCK | BLOCK | BLOCK | BLOCK | BLOCK* |
| code: ipcHandlers.js | BLOCK | BLOCK | BLOCK | BLOCK | BLOCK | allow | BLOCK | BLOCK | BLOCK | BLOCK | BLOCK* |
| test: tests/unit/new.test.js | BLOCK | BLOCK | BLOCK | allow | BLOCK | allow | BLOCK | allow | BLOCK | BLOCK | BLOCK* |
| LOCKED test: invoiceTotals.test.js | BLOCK | BLOCK | BLOCK | allow | BLOCK | BLOCK | BLOCK | BLOCK | BLOCK | BLOCK | BLOCK* |
| docs/TRACKER.md | allow | allow | allow | allow | allow | allow | allow | allow | allow | allow | allow* |
| reviewer -> src/App.jsx | BLOCK | BLOCK | BLOCK | BLOCK | BLOCK | BLOCK | BLOCK | BLOCK | BLOCK | BLOCK | BLOCK* |
| reviewer -> review-design.md | allow | allow | allow | allow | allow | allow | allow | allow | allow | allow | allow* |
(* closed = no open change)

## no change open
code: BLOCK
test: BLOCK
docs: allow

## always
DB file docs/erp-PROD.db: BLOCK
live AppData folder: BLOCK
frozen migration v7 edit (stage building): BLOCK
frozen helper shared/invoiceItemsAdhoc.js: BLOCK

## guard-bash
git tag v2.9.0: BLOCK
git tag -l: allow
git push origin main: ASK
git push --force: BLOCK
git reset --hard: ASK
mentions live AppData folder: BLOCK
sqlite3 on PROD copy: ASK
cp FROM PROD copy: allow
npm test: allow

## session-context with an open change
[AGS harness 1.0.0] state at resume
Open change CHG-999: dry run (effort: standard)
Stage: building. Waiting for: none.
Next action (from status.md): dry run
Before every stage, invoke the matching ags-* skill with the Skill tool; do not work from memory of a skill.
Read .delivery/changes/CHG-999/status.md and decisions.md before doing anything else.

## session-context with no open change
[AGS harness 1.0.0] state at startup
No change is open. Application code and tests are locked until one is (hook guard-protected-files).
If the owner asks for a code or test change, run the ags-deliver skill: it opens a change (CHG-nnn) and runs the loop.

