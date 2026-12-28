# Independent review 1 - product / delivery process owner

Reviewer: independent PM / delivery-process review. Repo `feat/harness-v1`, commit 8e2a020. Date 2026-12-28.
I read: `docs/harness/{README,process,roles-and-agents,how-to-use,rules,hooks,research,skills,files-and-folders}.md`, `.claude/HARNESS.md`, the skills `ags-deliver, ags-analyze, ags-design, ags-ui-craft, ags-test-plan, ags-build, ags-verify, ags-review, ags-close, ags-erp-knowledge`, `.claude/agents/ags-reviewer.md`, the templates in `.delivery/templates/`, `docs/TRACKER.md`, `.claude/settings.json`, `.claude/hooks/lib/common.js` and the stage logic of `guard-protected-files.js`. I did not read `docs/harness/reviews/dry-run-1.md` or any other review.

## VERDICT: CONDITIONAL

The skeleton is good and better than most community harnesses in two respects: hard rules are enforced by hooks rather than prose, and every stage hands off through a file with a resumable `status.md`. The one-agent-plus-one-reviewer choice is defensible. It cannot go live as is, for four reasons:

1. The harness depends on things that do not exist yet (F1, F2).
2. The owner approves a design and demo that the reviewer has not yet looked at (F3).
3. Hook enforcement keys off a file the agent itself writes, with no gate check (F4).
4. There is no lane for an urgent bug fix, a release, a rollback or a behaviour-preserving refactor. Yet the tracker's very next epic (Foundation: the `ipcHandlers` split, transactions, `main.cjs` fixes) is exactly that kind of work (F5, F6, F7).

The cost for the owner is also too high for small changes (F8, F9).

---

## Findings

### F1 - The harness cites artefacts that do not exist, and one of them blocks all UI work (major)
Evidence:
- `ags-verify`: "when `npm run verify` exists, use it". `package.json` has no `verify` script (grep returned only `harness:check` and `test:harness`).
- `ags-test-plan` and `ags-erp-knowledge` rely on `docs/audit/test-matrix.md`. `docs/audit/` contains only `baseline-results.md`.
- `ags-ui-craft` pass 1: "No look work without them" (`.claude/design/PRODUCT.md` and `DESIGN.md`). `.claude/design/` and `src/styles/tokens.css` do not exist. `files-and-folders.md` says "(created in the UI work)".

Impact:
- The "test matrix" is the only bridge between per-change acceptance criteria (AC-001 in CHG-nnn) and a feature-organised suite with no ticket names (see F10). It does not exist.
- Every UI change is blocked by the skill's own rule. The tokens task (F-C1) is itself a UI change, so the rule is circular.
- Skills that say "when X exists" will quietly skip X forever.

Fix:
- Add a bootstrap change, "CHG-001 harness bootstrap", before any feature work. It creates `npm run verify`, an initial test matrix seeded from the existing tests, `PRODUCT.md` / `DESIGN.md` seeded from `docs/design.md`, and `tokens.css`.
- Until it is done, remove the "when exists" fallbacks and mark the affected skill steps as disabled. State this in the README "Honest limits".

Confidence: high.

### F2 - Review #1 comes after the owner approves the design, so G2 approves unreviewed work (major)
Evidence: `process.md` stages 2 (G2) -> 3 (test plan) -> 4 (reviewer #1 on design and test plan). If the reviewer finds a design blocker, the defect table says "design -> architect; G2 again if scope or demo changed". The owner has by then spent their approval, and may be asked again.

Why it matters: the owner is the scarcest resource. They should approve something that has already survived an independent check.

Fix: run reviewer #1 on spec + design + demo notes before G2. The test plan can follow G2 and get a light check. Reviewer #1 should also compare `request.md` (verbatim) with the AC list, so a misreading by the analyst hat is caught. Today nobody independent does this: the mode-design checklist starts from the spec as given.

Confidence: high.

### F3 - The hooks trust a stage field the agent writes itself, and no gate is enforced (major)
Evidence:
- `guard-protected-files.js` decides on `change.fm.stage` only (lines 78-87). `waiting_for` is never read.
- `status.md` sits in `.delivery/`, which "never guards" (`hooks.md`).
- Nothing stops the agent writing `stage: building` straight after G1. G2 approval is only a convention (`decisions.md` plus the Approvals log).
- `harness:check` is 139 lines and does not check the tracker.
- `README.md` says hooks "physically block" dangerous things. This is overstated for the gates themselves.

Impact: the two most valuable owner controls (G2 look approval and G4 acceptance) are the least protected. A mis-triaged or forgetful agent breaks them without any hook firing.

Fix, cheap and in proportion:
- Make the stage hook also require `waiting_for: none`, and require an Approvals-log or `decisions.md` line `G2 approved <date>` in the change folder before stage `building` is accepted.
- Have the session-start hook print the gate state.
- Accept that this is a speed-bump, not security, and say so.

Confidence: high on the gap, medium on how much it matters in practice.

### F4 - Only one "open change" is supported, which breaks mid-way requirements and urgent fixes (major)
Evidence: `openChange()` returns the newest `updated` change whose stage is not `closed`. Both the hooks and `session-context` assume one. `how-to-use.md` says only "Tell the conductor; it goes into the tracker Inbox first, then into the right change (or a new one)".

Problems:
- There is no change-control rule. Nowhere does it say when a new requirement is added to the open spec (version bump), when it becomes a new change, or what happens after G2 or during build. A bump after G2 invalidates the approved demo, the red tests, the locked characterization tests and review #1. None of this is described.
- If a second change is opened (a hot fix while CHG-nnn waits at G3), the hook silently governs on whichever was updated last. Edits to the first change's files could then be allowed or refused by the wrong stage.
- A change stuck at an owner gate for weeks has no parking or stale state.

Fix:
- Write a short "Change control" section in `process.md`:
  1. New requirement before G1: add it to the spec.
  2. After G1: impact note (criteria, slices, tests, demo affected) and an owner choice of "add now (re-gate from stage X)" or "new change".
  3. A table of what is invalidated at each stage.
- Add a `parked` stage, and let the hooks handle exactly one active change by an explicit `active` marker rather than the newest date.

Confidence: high.

### F5 - No fast lane for a production bug (major)
Evidence: `ags-deliver` says "Use for ANY change". Trivial means "one file or wording, no behaviour or data change". A wrong invoice total in the live shop is a money-rule bug. It is `risky`, so it gets the full loop, three owner gates and two opus reviews, plus the `/clear` ritual.

Fix: define an explicit `hotfix` track.
- Pre-conditions: a repro, and a failing test first.
- Gates: owner "go" and owner acceptance only.
- The reviewer runs after the fix, and the full spec is written afterwards (before release, not before the fix).
- A mandatory data-safety check for anything touching stored values.
- Include a backup-before-install and a rollback step.

Confidence: high.

### F6 - Release, build gate and rollback live in the tracker but are not part of the process (major)
Evidence:
- `grep` finds no "release" or "hotfix" in any skill. `ags-close` stops at "propose commit".
- The build gate (all items Done, `npm run verify`, owner checks, real-copy rehearsal, `smoke:packaged`) is a paragraph in `TRACKER.md` section 5, with no owner skill or template.
- "Rollback" appears as one line in `handoff.md` ("How to roll back") and one item in `ags-design`.

Missing:
- Version bump and release notes (the repo has `RELEASE_NOTES_*.md`).
- An installer build and a clean-machine smoke test.
- A pre-upgrade backup of the owner's `erp.db`, with the restore steps tested once.
- A rollback decision rule: for a migration, "restore this file" is the only real rollback, so say so.
- Who deploys to the shop machine, and what is checked after.

Fix: add an `ags-release` skill and a `release.md` template. It should be owner-triggered and carry its own G5 ("I install it at the shop"). The first release needs a rehearsed restore.

Confidence: high.

### F7 - No track for behaviour-preserving refactor or infrastructure work, and the tracker's next epic is exactly that (major)
Evidence: the effort scale (`trivial`, `standard`, `risky`) has no class for refactor or chore. Foundation items F-A1 to F-A5 (`ipcHandlers` split, response envelope, `main.cjs` bugs, indexes, transactions) are behaviour-preserving or infrastructure. They would be forced through Given/When/Then criteria, G2 "demo" (nothing visible), and a design stage. The analyst template has no way to say "spec = characterization tests".

Fix: add a `refactor` track.
- The spec is "behaviour that must not change", expressed as the locked characterization tests plus an invariant list.
- Gates are G1 (scope only) and G4.
- There is no demo.
- The reviewer is told to diff test expectations.
- Mutation-style checks apply to touched invariants.

Confidence: high.

### F8 - Too many owner touch-points for small and medium changes; gate messages are not tuned for a non-developer (major)
Count for a standard change: G0, G1, G2 (N rounds), G3 (N rounds), G4, a commit question, a `/clear` plus `/ags-deliver continue` suggestion at each gate, plus the "hands off the keyboard" window-suite pause. That is at least 6 owner turns even when everything goes right.

Specifics:
- G0 asks the same generic question ("what else do you want here? any requirement not written anywhere?") at the start of every change. By the third change this becomes a reflex answer ("no").
- Trivial changes still pass G0 and G1, since `process.md` says "G0 check-in (start of every change)".
- G0 and G1 are adjacent and can be one message ("here is my reading and the criteria; anything missing?").
- `/clear` after every gate is a developer habit. A shop owner who forgets it loses nothing, but one who types it wrong may get a blank session.

Fix:
- Merge G0 into G1 for standard changes.
- Ask the G0 question only at a feature-area or epic start.
- Trivial: one confirmation message and a final accept.
- Have the conductor offer `/clear` only when context is large.
- Put a "what you do next in one line" at the top of every gate message, in plain language, with a default.

Confidence: high on count, medium on remedy.

### F9 - Cost for small changes is disproportionate (major)
- Trivial is defined so narrowly (one file, no behaviour change) that almost nothing qualifies. A trivial change still triggers the opus reviewer at high effort with up to 60 turns, plus conductor verify, QA, ac-trace and close updating docs/tracker/matrix/learnings.
- Standard-level work for one rate-field fix would produce about 14 files per change (request, spec, design, test-plan, locked-tests, slice report, verify, qa, two reviews, ac-trace, feedback, decisions, defects, handoff, status) plus 5 doc updates.
- The harness's own research says the best-supported factor is "scale effort to task size", but the only scaling is the trivial/standard/risky switch. METR's RCT (a 19% slow-down on real repos despite a perceived 20% speed-up) is a reminder that process overhead and review time are real costs. The harness records metrics, which is good, but no budget or stop rule exists.

Fix:
- Add a `small` level (one slice, no demo, no review #1, one single-file spec with 3-5 ACs, reviewer #2 on a cheaper effort).
- Give the owner a one-line "this will take about N gates and M reviews" before starting.
- Let the owner choose at G0.
- Cap `ags-close` housekeeping for small changes to tracker row + handoff.

Confidence: medium-high.

### F10 - Test-suite policy: sound principle, but three gaps make it unstable in practice (major)
Evidence: `ags-test-plan`, `docs/audit/baseline-results.md` (2 window suites flaky on first run), `ags-verify` ("a failing window suite is re-run alone once; if it passes, record it as a known flake").

Problems:
1. **Characterization tests versus intended change.** The tester pins "what it does TODAY" for code that will change, and the hook locks them from `design-reviewed`. A behaviour-changing slice will, by design, make some of them fail. The only way out is "tester hat may change it, with a note in decisions.md", but the hook still blocks the edit and the agent (not the owner) edits `locked-tests.txt`, so the lock is theatre. Split the list into `preserve` (locked) and `expected-to-change` (tied to an AC, editable by the tester with a recorded reason).
2. **"One clean stable suite" contradicts a standing flake tolerance.** A re-run-once rule means a flake is green by default. A test lead would require a quarantine tag with an owner and an expiry date, and window suites that need the owner's keyboard and mouse moved to something headless (Playwright is already a planned spike). "Hands off the keyboard for two minutes" on the owner's own PC is also a recurring owner cost.
3. **The matrix is a manually maintained Markdown table.** It will drift. Generate it from test titles or tags, for example `describe('[invoice.status] ...')` / an `@ac` tag, and let a script list uncovered invariants. Without that the "no ticket-named tests" rule cannot be traced back to ACs after the change closes (the change folder's `ac-trace.md` is the only link and it lives in `.delivery`).
4. Missing pieces a senior test lead would ask for: a test-time budget per layer (unit seconds, integration minutes, windows kept small), deterministic data and clock rules in one place, test-data fixtures built from the (PRODUCTION-copy) shape rather than invented, a coverage ratchet (c8 is planned but not in the skill), visual-regression or screenshot baselines for the print/PDF output, and a stated policy that "risky" money tests are property-based or table-driven.
5. **Manual "break each new safety rule once" by `git worktree`**: in this repo a fresh worktree has no `node_modules`, and the Electron-ABI native module (`better-sqlite3`) needs a rebuild. The path is inside OneDrive. Make it a one-line script (`scripts/mutate.cjs`) on a temp copy, or run it only for `risky`, and consider Stryker on `shared/` where the money rules live.

Confidence: high on 1 and 2, medium on 3-5.

### F11 - Roles and gates: the reviewer is the one real control, but the tester is not independent; spec has no independent check; the "different model" claim depends on the main model (major)
- The same agent writes the spec, the design, the tests, the code, and then runs verify and the QA trace. The "tester independence without a separate agent" argument (`roles-and-agents.md`) is that tests come before code. That prevents test-after-the-fact rationalisation but not a shared misreading of the requirement. The independent reviewer is the only break, and it first reads the spec as given (F2).
- `ags-reviewer.md` pins `model: opus`. If the owner's main session is Opus, the "different model" property disappears silently. Say "different from main, or the strongest available" and have the session-start hook record the main model name.
- Reviewer #2 is asked to do both a full AC trace, a code-quality pass, and to run checks, including window suites that need the owner's screen. Give it explicit permission to skip window suites and rely on `verify-report.md` plus a re-run of unit and the touched integration suite.
- `ags-close` runs after review #2: the tracker, handoff, docs and matrix updates are never independently checked. A 10-line close checklist in `harness:check` would catch most drift.
- Where I think the design is right: one main agent plus one reviewer. Further agents would add hand-off loss and cost and would not touch the real risk (a misunderstood business rule). The better investment is an independent check on the spec, not a second developer. I would not add agents.

Confidence: medium-high.

### F12 - UI/UX craft: good de-slop list, weak on UX research and on demo-to-build fidelity (major)
What is sound: the tells list, decision-not-decoration rules, tokens-first, states checklist, a11y lint, frozen Jama | Maal layout, two demo options, owner approval before building.

What a senior UX designer would change:
1. **Static HTML demo is a second implementation.** It will not match the real React components (focus order, table density, Marathi text rendering, scroll, real data volumes), so G2 approves something that G3 then changes. Build the demo from the real components in a hidden dev route or a throw-away branch, or at minimum record screenshots of the real app with the CSS overridden.
2. **Eleven sequential "passes", one per commit** is heavy for a single form change. Make pass 1-2 (contract and evidence) per project and the rest a checklist applied to the screens touched. The "0-10 score, below 8 = conditional" is subjective and invites argument; replace with pass/fail on the checklist plus the owner's G2/G3 verdict.
3. **No task-level UX.** For a shop, the metric is "time to make an invoice, keystrokes, mistakes". Add: top 3 user tasks per screen, keyboard-only path, speed targets, error-prevention (confirm only for money-destructive acts), and a 10-minute trial with the actual counter staff on a build, not just the owner.
4. **Print and PDF look** (invoices, ledgers) is the real brand surface; it is not in the passes.
5. **`npx impeccable detect`** is an external tool; a pinned version and a read of its package is stated, but there is no approval rule beyond the pre-approved install list. Fine, but keep it optional.
6. **Dependency**: everything in `ags-ui-craft` depends on F1's missing files.
7. The owner is a non-designer: "A/B with 3 lines each" is good; add a one-sentence "why" in business terms and a "what you lose" line for each option.

Confidence: medium-high.

### F13 - Traceability and ID sprawl (minor)
There are at least five ID schemes (tracker item ids such as F-A1/P1/E5, CHG-nnn, AC-nnn per change, To-Do ids, audit ids). Nothing says which CHG implements which tracker row beyond "add a tracker row". AC ids restart per change, so "AC-001" is ambiguous in the matrix and in commits. Fix: ACs become `CHG-012/AC-001`; the tracker row carries the CHG id; the commit message carries both; the matrix carries the AC id.

### F14 - Definition of Done is present but only at close, and no definition of Ready (minor)
`ags-close` has a good DoD. There is no Definition of Ready before build (spec approved, test plan reviewed, demo approved, owner UAT steps written). There is no owner UAT script template: G4 refers to "the owner-check list in `docs/testing.md`", but nothing says who writes it, when, or in what words. For a non-developer owner these should be 5-10 plain steps with expected results, written at G1/G2 from the ACs and shown at G4. Add `uat.md` to the templates.

### F15 - Context-loss and reliability risks in the "skill text is not remembered" design (minor)
The conductor must re-invoke each stage skill each time (including once per slice) and tell itself via `next_action`. This is reasonable, but there is no recovery for a corrupt or missing `status.md`, and Markdown front matter edited by an LLM is fragile. Anthropic's long-running-agent article chose JSON for its feature list because models corrupt it less. Consider a small `status.json` (or have a script write it) and have `harness:check` validate every change folder.

### F16 - Guide is understandable but long and not role-addressed (minor)
README is a good one-pager. The owner-facing parts are spread over README, how-to-use, process, rules. For a non-developer I would add a one-page "Your five moments" card (see below) and cut jargon (conductor, hat, characterization, ADR) from anything the owner reads at a gate.

### F17 - Hook-wiring is unverified, with a Windows path risk (minor)
`settings.json` uses `"shell": "bash"` and `$CLAUDE_PROJECT_DIR`; the hooks guide admits it "cannot be exercised from inside the session that wrote it". The project path contains spaces and parentheses (`OneDrive - Deloitte (O365D)`), so the quoted `"$CLAUDE_PROJECT_DIR"` is right, but this is the exact thing that breaks on Windows. Until the first new-session check is done, treat every hook rule as "unproven". Add a mandatory "wiring check" step to CHG-001 and fail loudly if the SessionStart message is absent.

---

## What I would remove or simplify
- Merge G0 into G1 for standard changes; keep G0 only at the start of an epic or page cluster.
- The `/clear` suggestion at every gate; suggest it only when context is large.
- The 0-10 "could this be any app" score; use checklist pass/fail and the owner's verdict.
- Eleven UI passes per change; keep two project-level passes and a screen checklist.
- `defects.md`, `feedback.md`, `decisions.md` and `status.md` as four separate files for a small change; one `change.md` log with sections would do. (Keep separate files only for standard and risky.)
- Reviewer #2 doing both full trace and quality at opus/high for trivial changes.
- The "git worktree" mutation step as a general rule; limit to risky, script it.
- Duplicated state: stage lives in `status.md`, the tracker row, `decisions.md` and the Approvals log. Pick `status.md` as the source and generate the tracker row's state from it, or at least check it in `harness:check`.
- Five ID schemes (see F13).

## Gaps in the owner experience
- The owner cannot tell at a glance what is expected of them. Add a card: **"Your five moments: (1) tell me what you want, (2) check the list of things I understood, (3) choose between pictures, (4) try the real thing, (5) say accept; I will ask for nothing else."**
- Gate messages are specified as Done / Decisions / What I need. For a non-developer, add: "if you do nothing, X happens", "this takes you about N minutes", and for G4 an actual step-by-step trial script.
- No "I'm unsure, what do you recommend?" path other than the recommendations inside the gate. No tracker view of "what is waiting on me" outside the dashboard line.
- No way to say "pause this", "cancel this change", "I changed my mind after G2" (see F4).
- No estimate or budget shown before the work starts, and no end-of-change cost summary the owner can read ("3 reviews, 2 fix rounds, about X").
- No explicit release moment: the owner is not told when to install in the shop, what to back up first, or how to go back (F6).
- Staff or shop feedback is not a channel; all feedback is the owner's.
- Hands-off-keyboard windows suites on the owner's own laptop: schedule or move to headless.
- The Marathi text path, printing, and real printer checks are manual owner tasks, and the harness does not say how they are tracked between releases.

## What I did not check
- Whether the hooks actually fire in a live Claude Code session on this Windows machine (explicitly unverified by the authors).
- The hook tests' content and whether `npm run test:harness` and `npm run harness:check` pass (I did not run them; I only read the hook source around stage logic).
- The contents of `ags-improve`, `references/*.md`, `skills.md` in depth, and the rest of `ags-erp-knowledge`.
- Whether the invariants in the references match the code.
- Actual token and time cost; I used documented figures and general estimates only.
- Other reviews (I deliberately did not read `docs/harness/reviews/*`).
- The quality of a real run end to end; I judged the design on paper only.

## Comparison with other published methods
All pages fetched 2026-12-28 and treated as untrusted data. No page contained an instruction aimed at me. I noted the usual agent-install prompts (OpenSpec "paste this setup prompt", Superpowers OpenCode "fetch and follow remote instructions", METR's training-data canary notice) and followed none of them.

| Method | What it does | Better than this harness | Missing from / unnecessary in the AGS harness |
|---|---|---|---|
| [GitHub Spec Kit](https://github.com/github/spec-kit) | constitution, specify, plan, tasks, implement, then a `converge` loop until "Converged"; separate bug-fix and idea-assessment extensions | explicit bug-fix track (F5); a repeat-until-converged check as one command; an "assess go / kill" step before specifying | has no independent reviewer and no owner-gate machinery; the AGS harness is stricter on evidence |
| [OpenSpec](https://github.com/Fission-AI/OpenSpec) | change folder with proposal, spec deltas, design, tasks; `archive` merges the delta into living specs; "fluid, not gated" | **archive step updates a living spec**, so the project always has a current "what the system does" doc (AGS has only per-change specs plus a hand-kept matrix, F10.3, F13); optional explore step | no change-control either (says it is fluid); AGS adds gates and hooks it lacks, which are appropriate for a money app |
| [BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD) | named specialist agents, "Fast Lane" for small changes versus "Full Depth", optional Test Architect (risk-based strategy, traceability, release-gate decisions) | **a fast lane** (F9, F5); a release-gate role (F6) | the many-persona design is what AGS rightly avoided; its documentation is not specific on human gates |
| [Superpowers](https://github.com/obra/superpowers) | brainstorm and design sign-off, plan approval, worktree with clean baseline, TDD, review between tasks, finish-branch choice (merge / PR / keep) | the "finish the branch" choice at the end; a clean-baseline check before starting (AGS has baseline-results, but not per change); small designs for small changes | AGS copies its iron laws, which is sound; it does not copy the per-task review, which would cost too much here |
| [Anthropic: effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents) | initializer plus coding agent, a progress file, a JSON feature list with pass flags, one feature at a time, browser-automation end-to-end tests, a startup routine that runs a smoke test | machine-readable status and AC list (JSON) that the agent can only flip (F15); an end-to-end smoke run at the start of every session | AGS is heavier, because it adds human gates and a reviewer; the open question Anthropic itself states (one general agent versus specialised ones) is the same one this harness bets on without data |
| [MAST: Why Do Multi-Agent LLM Systems Fail?](https://arxiv.org/html/2503.13657v3) | 14 failure modes in 3 groups: specification issues, inter-agent misalignment, task verification; over 1,600 annotated traces | supports the choice of few agents and file hand-offs, and an explicit verifier | measures multi-agent frameworks on benchmarks, not a human-gated single-agent harness; does not study over-process or owner fatigue |
| [METR RCT, 2025](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/) | 16 experienced developers, 246 issues: AI-allowed took 19% longer; they believed they were 20% faster; the page says it is superseded by a 2026 update | reminder to measure rather than believe | AGS does record metrics but has no budget or stop rule; the study is about tool use, not a harness, so it is only a caution (and the page flags that its results are out of date) |

Weak spots in my own research: Spec Kit's page did not list the `clarify` and `analyze` commands, and I did not find a study on process overhead for solo-owner AI delivery. The comparison therefore rests on project documentation plus two studies that do not address this exact setup.

## Conditions to move from CONDITIONAL to PASS
1. A bootstrap change that creates `npm run verify`, the test matrix, `PRODUCT.md` / `DESIGN.md` and `tokens.css`, and proves the hooks fire in a new session (F1, F17).
2. Reviewer #1 moved before G2, and it checks `request.md` against the ACs (F2).
3. Change-control section, an `active change` marker, and gate checks in the hook (F3, F4).
4. Three extra lanes: hotfix, refactor, small; plus a release skill with backup and rollback (F5, F6, F7, F9).
5. Test-policy fixes: preserve versus expected-to-change, a flake quarantine rule, a generated matrix (F10).
