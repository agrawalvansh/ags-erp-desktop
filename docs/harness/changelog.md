# Harness changelog

## 1.1.0 - 2026-12-28 (after the two independent reviews; triage in [reviews/triage-1.md](reviews/triage-1.md))
Hooks and enforcement
- **PowerShell is guarded** like Bash (it was completely unguarded); permission rules added as a second wall (deny tags / force-push / the PROD file, ask on push); both guards fail closed (`onFailure: block`).
- `guard-bash` rewritten: per-segment checks, git global options stripped, more tag/push/destructive spellings, PROD allow-list per segment, live folder across commands, text-only commands ignored, a read-only allow-list for the reviewer agent.
- `check-test-output` also wired to `PostToolUseFailure` (non-zero exits never reached it before); dead `exit_code` path and the loose `ERROR` pattern removed.
- `guard-protected-files`: case-insensitive paths, `\\?\` and worktree paths; stage names that fit the work (tests editable from `designed`); stage validation with a helpful message; `parked` / `cancelled`; no skipping review #1; owner prompt when an owner gate is cleared; code needs no pending gate and a recorded approval; locked entries support `./`, case, directories and globs; `locked-tests.txt` writable only while the tester works; hook files and `settings.json` ask the owner (dated maintenance marker); `frozen.json` never written by a tool.
- Frozen check also covers `safeAddColumn` and is compared with the release commit in git.
- `.delivery/ACTIVE` replaces "newest date wins"; ISO dates required.
- Tests: 21 -> 39 (case variants, `\\?\`, worktree, settings wiring, failure event, chained commands, quoted text, stage typos, ACTIVE, locked-entry forms, reviewer Bash, CRLF). Three new rules were broken on purpose and the tests caught each (one test case had to be added first).
Process
- **Independent review #1 now comes before your G2 approval** and also compares your verbatim request with the acceptance criteria.
- New lanes: effort `trivial` / `small` / `standard` / `risky`; kinds `hotfix`, `refactor`, `chore`, `release`; new skill `ags-release` (backup, rehearsal, build, rollback, G5); `ags-improve` and `ags-release` are owner-only.
- Change control, Definition of Ready, `uat.md` (your test script), ids `CHG-nnn/AC-nnn`, plainer gate messages that start with "What you do next", fewer questions inside a cluster, `/clear` offered only when needed.
- Test policy: PRESERVE (locked) vs EXPECTED-TO-CHANGE tests; flaky log `.delivery/flakes.md`; break-a-rule-once done in place and reverted (no worktree).
- UI craft: two project-level steps once per area, then a pass/fail checklist per screen (no score), task speed, print/PDF look, business-language options; demo marked illustrative.
- Reviewer: `maxTurns` 100, partial/complete marker, model chosen different from the session, may skip window suites; risky changes re-do a break-the-rule check.
- `harness:check`: no longer scans review reports, accepts the real event names, checks the wiring, validates change folders, checks the maintenance marker is not committed; `ags-verify` runs it every time.
- Guide: "your five moments" card, honest limits updated (hook wiring verified live by the reviewer), one stage table in `process.md`.

## 1.0.0 - 2026-12-28 (draft, before independent review)
First version, built on branch `feat/harness-v1`.
- Skills-first design: one main agent wears the analyst, architect, tester and developer hats through skills; the conductor skill runs the loop and the owner gates G0-G4.
- One separate agent: `ags-reviewer` (fresh context, read-only, different model), twice per standard change.
- Skills: `ags-deliver`, `ags-analyze`, `ags-design`, `ags-ui-craft`, `ags-test-plan`, `ags-build`, `ags-verify`, `ags-review`, `ags-close`, `ags-improve`, `ags-erp-knowledge`.
- Hooks: `guard-protected-files.js`, `guard-bash.js`, `check-test-output.js`, `session-context.js`, with 21 tests; frozen-migration manifest for v1-v7.
- `.delivery/` working folder with templates; `scripts/check-harness.js`; this guide.
