# Harness changelog

## 1.2.0 - 2026-12-29 (skill-writing guide, craft packs, skill audit)
Added, from the owner's goal "minimal, senior-level code, a clean UI and a stable test suite, written the same way for old and new work":
- **[Skill-writing guide](skill-writing-guide.md)** (best of Anthropic's skill best practices, the Claude Code skills docs and the `skill-creator` and `plugin-dev` plugins, with the places they disagree resolved) and the owner-started skill `ags-write-skill` that follows it.
- **Five craft packs**, each a short `SKILL.md` (rules that must survive, a pass/fail checklist, reasons) plus on-demand references with their sources: `ags-code-craft` (minimal, reuse-first code and the behaviour-preserving shrink protocol, with a coverage gate), `ags-backend-craft`, `ags-integration-craft`, `ags-test-craft`, and an extended `ags-ui-craft`. Why this layout: a preloaded skill carries only its `SKILL.md`, so the checklists live there and the detail in references.
- The stage skills now load the right pack (`ags-design`, `ags-build`, `ags-test-plan`, `ags-review`, `ags-verify` report line counts); the reviewer agent preloads `ags-code-craft`.
- **Skill audit** ([reviews/skill-audit-1.md](reviews/skill-audit-1.md)): descriptions rewritten key-use-case first, the reason added to the hard rules (`ags-build`, `ags-test-plan`, `ags-close`), the conductor's critical rules moved to the top, the compaction wording in `ags-build` corrected.
- `check-harness` now treats `ags-write-skill` as owner-only. Research sources and confidence: [research.md](research.md).
- **Size report** `.claude/skills/ags-code-craft/scripts/size-report.js` (non-blank lines, files over 600, customer/supplier twin similarity, `--vs <ref>` delta). It lives inside the skill, not in `scripts/` (protected application territory), and only reads git.
- **After the two independent reviews** ([review-3-dev.md](reviews/review-3-dev.md), [review-3-pm.md](reviews/review-3-pm.md), both CONDITIONAL; every finding handled in [triage-3.md](reviews/triage-3.md)):
  - *Corrected facts*: `better-sqlite3` 13 loads in plain Node (the "only inside Electron" statements were wrong; the real coupling is `db.js` asking Electron for its folder); the app prints with jsPDF + `PDFtoPrinter.exe`, not Electron's `printToPDF`; the pre-migration backup is an unverified file copy; handler counts (76 + 4 = 80, the same as the allow-list, `auth:login` included; an earlier count of 77 included a comment line); the money formatting helpers; the Stryker `node:test` statement; the arXiv claims were softened.
  - *Registry plan rewritten* (`ipc-contract.md`): the sandboxed preload cannot share a channel list, the sender check goes in a guarded `ipcMain` that only `main.cjs` passes (tests use a fake), transactions are opt-in and synchronous only, schemas pin today's loosest accepted input first.
  - *Rules made operational*: countable proxies for "minimal" (non-blank lines, files and exports, flags and party branches in shared code); slice-report and handoff templates carry size, reuse-search and coverage rows and `npm run harness:check` fails a refactor without them; the commit policy for a refactor is asked at G1; a React page shrink is blocked until a component test harness exists; coverage is "measure the baseline, then set one floor".
  - *Fixes*: `npm run lint` is back to 0 errors (the harness had added 21); the check also fails when the version in the owner guide differs from `HARNESS.md`; the stale 1.1.1 strings were corrected.
  - *Confirming pass* ([review-4-verify.md](reviews/review-4-verify.md), the `ags-reviewer` agent on a different model): CONDITIONAL, 0 blockers; it found that the first fixes had copied a wrong handler count (a comment line counted: it is 76 + 4 = 80 and `auth:login` is in the allow-list), that the reviewer cannot run the size script (the conductor runs it and pastes the output), that the refactor-rows check accepted an empty template, and a few stale labels. All fixed; see the end of [triage-3.md](reviews/triage-3.md).
  - *Queued, not done here* (app or test-suite changes, in the tracker): decouple `db.js` from Electron, a component-test harness, real verified backups, file logging, the Windows toast `setAppUserModelId`, Electron hardening, lint rules for size.

## 1.1.1 - 2026-12-28 (fixes from the confirming review, see [reviews/review-2-verify.md](reviews/review-2-verify.md))
The confirming review (the first real run of the `ags-reviewer` agent) confirmed the 1.1.0 fixes and found defects in them:
- **Approvals could not fail**: the decisions template's own example line satisfied every approval pattern. Approvals are now dated table rows only, the example no longer matches, and a test copies the real template and expects a refusal.
- **Gates could be skipped by downgrading** `effort` or `kind`: changing them after the analysis, moving a change back past review #1, and creating a status file at a stage other than `intake` now ask or are refused.
- **Bash guard**: opens wrapper shells (`bash -c`, `powershell -Command`, `cmd /c`) and `$( )` / backtick substitutions (but not heredoc text); `xargs`, `eval`, `iex`, encoded PowerShell and command-line git aliases ask; bundled force flags (`-uf`) and `git tag -a v1 -m -l` are caught; the PROD copy asks next to any destructive verb, in pipelines, by glob and with unspaced redirects; reading the live folder with `cat`/`head`/`type` is denied again (a regression in 1.1.0), the wildcard spelling is caught, and the repository folder name `ags-erp` next to an AppData temp path is no longer mistaken for the live folder (found by the guard blocking a harmless command).
- **Reviewer allow-list**: unspaced and `&>` redirects, `awk`, `--output`, `git -c`, `find -fls`, `sort -o` refused.
- **Harness files**: agent files, `ags-*` skills and the maintenance marker itself now ask the owner (the marker always asks); the frozen check compares the shipped helper file with git too; a hotfix may write its reproduction test in `analyzed`.
- **Docs and skills**: the conductor no longer contradicts itself about `next_action`; hotfix ends by asking you to start `/ags-release`; a recovery note for a damaged `status.md`; the wiring check after publishing is a how-to step; honest-limits updated; the triage got a corrections section.
- Tests: 39 -> 48. Eight more rules were broken on purpose and caught ([reviews/mutation-log-1.md](reviews/mutation-log-1.md)).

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
