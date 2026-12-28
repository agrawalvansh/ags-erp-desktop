# Skills

A skill is a written playbook in `.claude/skills/<name>/SKILL.md` that the main agent loads when a stage starts. Only its name and one-line description sit in memory until then, which keeps the conversation light. The harness has 11 skills; the project's two older skills (`add-ipc-handler`, `web-design-guidelines`) stay as they are and are used inside the stages. Each `SKILL.md` is under 500 lines (checked).

| Skill | Hat | Used when |
|---|---|---|
| `ags-deliver` | conductor | you ask for a change (`/ags-deliver ...`) |
| `ags-analyze` | analyst | stage 1 (and again if design or QA finds the spec wrong) |
| `ags-design` | architect | stage 2 |
| `ags-ui-craft` | architect / reviewer | any change with a screen: demo and look review |
| `ags-test-plan` | tester | stage 3 (plan + characterize) and stage 8 (qa) |
| `ags-build` | developer | stage 5, once per slice |
| `ags-verify` | conductor | stage 7 |
| `ags-review` | reviewer agent | stages 4 and 9 (the agent loads it) |
| `ags-close` | conductor | stage 10 |
| `ags-improve` | maintainer | after close, or when the owner/reviews report a harness gap |
| `ags-erp-knowledge` | every hat | start of every stage |

### `ags-deliver`
**What:** the conductor. Opens a change, saves your words verbatim, triages effort (trivial / standard / risky), runs gate G0, then drives the stages in order, checking each stage's file before moving on. Runs gates G1-G4 in the fixed message shape and stops. Spawns the reviewer with a proper brief (objective, files, mode, output file, "read-only") and never pastes its own reasoning into it. Routes defects by root cause with a 3-cycle limit. Updates the tracker.
**Inputs:** your request, `docs/TRACKER.md`. **Outputs:** `status.md`, `decisions.md`, tracker updates. **File:** [SKILL.md](../../.claude/skills/ags-deliver/SKILL.md).

### `ags-analyze`
**What:** measures the current behaviour (with `file:line`, marking measured vs assumed), then writes the delta spec: owner requirements with their source, ADDED/MODIFIED/REMOVED scenarios, numbered Given/When/Then acceptance criteria (including negative and edge cases), what must not change, impact, assumptions, open questions with options. May not decide business rules, money or scope. **Outputs:** `spec.md`. **File:** [SKILL.md](../../.claude/skills/ags-analyze/SKILL.md).

### `ags-design`
**What:** approach and rejected alternatives; criterion-to-slice traceability; the slice table (owned paths, dependencies, kind, verify command, size cap); backend and IPC design; migrations per `docs/migrations.md`; UI spec and the small demo (through `ags-ui-craft`); risks and rollback; ADRs. Customer and supplier are designed once, generically. **Outputs:** `design.md`, `demo/`. **File:** [SKILL.md](../../.claude/skills/ags-design/SKILL.md).

### `ags-ui-craft`
**What:** the de-slop rules for this desktop ERP in order (contract first, evidence, delete first, copy, structure, typography, colour tokens, spacing and shape, motion, states and accessibility, verify), the list of likely "AI tells" in this app, how to build the small demo (static HTML, real-looking data, every state, two options), and the checklist the reviewer uses for look changes. Marketing-only advice is excluded. **File:** [SKILL.md](../../.claude/skills/ags-ui-craft/SKILL.md).

### `ags-test-plan`
**What:** the tester. **Plan mode:** for every criterion and invariant, one decision - REUSE, EDIT, EXTEND, CREATE or RETIRE/MERGE - recorded with the test it refers to; characterization tests that pass on today's code and are then locked; failing ("red") tests for new criteria; a coverage statement that says what is NOT tested. **QA mode:** each criterion run and traced to the assertion that would fail if the rule broke; every new safety rule broken once in a scratch copy to prove its test fails. Keeps one stable suite organised by feature, never by ticket. **Outputs:** `test-plan.md`, tests, `locked-tests.txt`, `qa-results.md`. **File:** [SKILL.md](../../.claude/skills/ags-test-plan/SKILL.md).

### `ags-build`
**What:** the developer, one slice per use. Red, green, refactor; no production code without a failing test; locked baseline tests are read-only; stays in the slice's owned paths; no extra features; stops after two failed attempts and writes the question. Writes a slice report with a spec-compliance checklist. **Outputs:** code, `slice-n-report.md`. **File:** [SKILL.md](../../.claude/skills/ags-build/SKILL.md).

### `ags-verify`
**What:** run by the conductor itself, not the developer hat: every check run fresh, the whole output read, the exit codes recorded in `verify-report.md`; window suites last with a "hands off" warning; a flaky window suite is re-run once alone and recorded as a flake. No "done" or "passing" claim without this. **File:** [SKILL.md](../../.claude/skills/ags-verify/SKILL.md).

### `ags-review`
**What:** the reviewer's procedure. Mode design (completeness, soundness, test plan, UI); mode final in two parts (spec compliance with `ac-trace.md`, then code quality, invariants and "other ways in"); mode verify (re-check only the fixes). **File:** [SKILL.md](../../.claude/skills/ags-review/SKILL.md).

### `ags-close`
**What:** checks the definition of done, writes the handoff, updates `docs/To-Do.md`, features/design/migrations/testing docs and the test matrix, updates the tracker, records metrics and lessons, triages harness feedback, proposes the commit (exact file list; asks first). **File:** [SKILL.md](../../.claude/skills/ags-close/SKILL.md).

### `ags-improve`
**What:** the harness maintainer: clusters feedback, classifies (wording / missing rule / knowledge / structural / reject), patches minimally, runs `npm run harness:check` and `npm run test:harness`, updates this guide and the changelog, bumps the version, reports in five lines. Structural changes are proposals for you, not edits. **File:** [SKILL.md](../../.claude/skills/ags-improve/SKILL.md).

### `ags-erp-knowledge`
**What:** the app knowledge every hat reads first: `references/invariants.md` (money, ledger identity, linked entries, invoice status, migrations, IPC, frontend conventions, environment safety), `references/commands.md` (exact commands and when to run which), `references/code-map.md` (where things live, measured duplication, protected paths), `references/gotchas.md` (known traps such as flaky window suites and line endings). The source of truth stays `.claude/CLAUDE.md` and `docs/migrations.md`. **File:** [SKILL.md](../../.claude/skills/ags-erp-knowledge/SKILL.md).
