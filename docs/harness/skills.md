# Skills

A skill is a written playbook in `.claude/skills/<name>/SKILL.md` that the main agent loads when a stage starts. Only its name and one-line description sit in memory until then, which keeps the conversation light. The harness has 12 skills (two of them can only be started by you); the project's two older skills (`add-ipc-handler`, `web-design-guidelines`) stay as they are and are used inside the stages. Each `SKILL.md` is under 500 lines (checked).

| Skill | Hat | Used when |
|---|---|---|
| `ags-deliver` | conductor | you ask for a change (`/ags-deliver ...`, `continue`, `status`, `park`, `cancel`) |
| `ags-analyze` | analyst | stage 1 (and again if design or QA finds the spec wrong) |
| `ags-design` | architect | stage 2 |
| `ags-ui-craft` | architect / reviewer | any change with a screen: demo and look review |
| `ags-test-plan` | tester | stage 3 (plan + characterize) and stage 8 (qa) |
| `ags-build` | developer | stage 5, once per slice |
| `ags-verify` | conductor | stage 7 |
| `ags-review` | reviewer agent | stages 4 (before G2) and 9 (the agent loads it) |
| `ags-close` | conductor | stage 10 |
| `ags-improve` | maintainer (**you start it**) | after close, or when the owner/reviews report a harness gap |
| `ags-release` | release (**you start it**) | you want a build for the shop |
| `ags-erp-knowledge` | every hat | start of every stage |

### `ags-deliver`
**What:** the conductor. Opens a change, saves your words verbatim, chooses kind (feature, fix, hotfix, refactor, chore, release) and effort (trivial, small, standard, risky), keeps the one active change in `.delivery/ACTIVE`, runs the check-in (G0), then drives the stages in order, checking each stage's file before moving on. Runs gates G1-G4 in a fixed plain-language shape that starts with "What you do next" and stops. Spawns the reviewer with a proper brief on a model different from the session's, and re-runs a review that is missing or partial. Handles change control, defect routing (3-cycle limit) and the tracker.
**Inputs:** your request, `docs/TRACKER.md`. **Outputs:** `status.md`, `decisions.md`, tracker updates. **File:** [SKILL.md](../../.claude/skills/ags-deliver/SKILL.md).

### `ags-analyze`
**What:** measures the current behaviour (with `file:line`, marking measured vs assumed), then writes the delta spec: owner requirements with their source, ADDED/MODIFIED/REMOVED scenarios, acceptance criteria `CHG-nnn/AC-nnn` in Given/When/Then (including negative and edge cases), what must not change, impact, assumptions, open questions with options, and your plain-language test script. For a refactor the spec is the behaviour that must not change; for a hotfix it starts with the reproduction. May not decide business rules, money or scope. **Outputs:** `spec.md`, `uat.md`. **File:** [SKILL.md](../../.claude/skills/ags-analyze/SKILL.md).

### `ags-design`
**What:** approach and rejected alternatives; criterion-to-slice traceability; the slice table (owned paths, dependencies, kind, verify command, size cap); backend and IPC design; migrations per `docs/migrations.md`; UI spec and the small demo (through `ags-ui-craft`); risks and rollback; ADRs. Customer and supplier are designed once, generically. **Outputs:** `design.md`, `demo/`. **File:** [SKILL.md](../../.claude/skills/ags-design/SKILL.md).

### `ags-ui-craft`
**What:** the de-slop rules for this desktop ERP: two project-level steps done once per area (design contract, evidence) and a pass/fail checklist for every screen a change touches (delete first, copy, structure, type, colour tokens, space and shape, motion, states and accessibility, task speed at the counter, print/PDF look); the list of likely "AI tells" in this app; how to build the small demo (static, illustrative, real-looking data, every state, two options each with a business-language why and what you lose); the look review the reviewer uses (checklist, not a score). Marketing-only advice is excluded. **File:** [SKILL.md](../../.claude/skills/ags-ui-craft/SKILL.md).

### `ags-test-plan`
**What:** the tester. **Plan mode:** for every criterion and invariant, one decision - REUSE, EDIT, EXTEND, CREATE or RETIRE/MERGE - recorded with the test it refers to; two kinds of tests for existing behaviour: **PRESERVE** (pass on today's code, then locked) and **EXPECTED TO CHANGE** (rewritten as red tests, not locked); a coverage statement that says what is NOT tested. **QA mode:** each criterion run and traced to the assertion that would fail if the rule broke; every new safety rule broken once in place and reverted (diff must match) to prove its test fails; flaky suites logged in `.delivery/flakes.md`. Keeps one stable suite organised by feature, never by ticket. **Outputs:** `test-plan.md`, tests, `locked-tests.txt`, `qa-results.md`. **File:** [SKILL.md](../../.claude/skills/ags-test-plan/SKILL.md).

### `ags-build`
**What:** the developer, one slice per use. Red, green, refactor; no production code without a failing test; locked baseline tests are read-only; stays in the slice's owned paths; no extra features; stops after two failed attempts and writes the question. Writes a slice report with a spec-compliance checklist. **Outputs:** code, `slice-n-report.md`. **File:** [SKILL.md](../../.claude/skills/ags-build/SKILL.md).

### `ags-verify`
**What:** run by the conductor itself, not the developer hat: every check run fresh, the whole output read, the exit codes recorded in `verify-report.md`; **always includes `npm run harness:check` and the frozen-migration check** (the backstop for what hooks cannot see); window suites last with a "hands off" warning; a flaky window suite is re-run once alone and logged as a flake. No "done" or "passing" claim without this. **File:** [SKILL.md](../../.claude/skills/ags-verify/SKILL.md).

### `ags-review`
**What:** the reviewer's procedure. Mode design, **before your G2**: your verbatim request vs the criteria, completeness, soundness, the test plan, the UI notes, whether your test script is followable; mode final in two parts (spec compliance with `ac-trace.md`, then code quality, invariants and "other ways in"; risky changes also re-do a break-the-rule check); mode verify (re-check only the fixes). Writes `status: partial` first and `status: complete` last. **File:** [SKILL.md](../../.claude/skills/ags-review/SKILL.md).

### `ags-close`
**What:** checks the definition of done (including your test script, the fresh verify report and the review verdict), writes the handoff (with the rollback), updates `docs/To-Do.md`, features/design/migrations/testing docs and the test matrix, updates the tracker (rows carry the CHG id), records metrics and lessons, triages harness feedback, proposes the commit with both ids and the exact file list (asks first), clears `.delivery/ACTIVE`. **File:** [SKILL.md](../../.claude/skills/ags-close/SKILL.md).

### `ags-improve`
**What:** the harness maintainer (**only you can start it**): clusters feedback, classifies (wording / missing rule / knowledge / structural / reject), asks you for today's maintenance marker before editing hooks, patches minimally, runs `npm run harness:check` and `npm run test:harness`, updates this guide and the changelog, bumps the version, removes the marker, reports in five lines. Structural changes are proposals for you, not edits. **File:** [SKILL.md](../../.claude/skills/ags-improve/SKILL.md).

### `ags-erp-knowledge`
**What:** the app knowledge every hat reads first: `references/invariants.md` (money, ledger identity, linked entries, invoice status, migrations, IPC, frontend conventions, environment safety), `references/commands.md` (exact commands and when to run which), `references/code-map.md` (where things live, measured duplication, protected paths), `references/gotchas.md` (known traps such as flaky window suites and line endings). The source of truth stays `.claude/CLAUDE.md` and `docs/migrations.md`. **File:** [SKILL.md](../../.claude/skills/ags-erp-knowledge/SKILL.md).

### `ags-release`
**What:** you start it ("make a build for 2.9.0"). Checks the build gate with evidence (all items done, fresh verify with all integration suites, your checks passed, migrations rehearsed on a copy of the real data, release notes), tells you in plain words to **back up `erp.db` first** and how to go back, builds and smoke-tests the installer (`dist-smoke`, `smoke:packaged`), and ends with gate **G5: you install it at the shop** and do the first-morning checks. Never creates tags or GitHub releases, never touches the shop's data folder. Also the last step of a hotfix. **Output:** `release.md`. **File:** [SKILL.md](../../.claude/skills/ags-release/SKILL.md).
