# Process - every stage and gate

The loop is run by the conductor skill [`ags-deliver`](../../.claude/skills/ags-deliver/SKILL.md). The state of a change is the front matter of `.delivery/changes/CHG-nnn/status.md`: `kind`, `effort`, `stage`, `waiting_for` (which owner gate, if any) and `next_action`. The id of the one active change is in `.delivery/ACTIVE`. A session-start hook prints the state, so a new session knows where it stands. **This page is the single table of stages and gates; the other pages refer to it.**

## Stages (in order)
| # | Stage | Who (hat / agent) | Reads | Writes | `stage` afterwards | Your gate |
|---|---|---|---|---|---|---|
| 0 | Intake, kind + effort | conductor | your words | `request.md`, `status.md`, tracker row | `intake` | G0 (start of a phase/cluster; otherwise folded into G1) |
| 1 | Analysis | analyst (`ags-analyze`) | request, code, tests, To-Do | `spec.md`, `uat.md` draft | `analyzed` | **G1** check what I understood |
| 2 | Design + small demo | architect (`ags-design`, `ags-ui-craft`) | spec, code | `design.md`, `demo/` | `designed` | - |
| 3 | Test plan + preserve tests | tester (`ags-test-plan`) | spec, design, existing tests | `test-plan.md`, tests, `locked-tests.txt` | `test-planned` | - |
| 4 | Independent review #1 | **reviewer agent**, mode design | request, spec, design, demo notes, test plan | `review-design.md` | `design-reviewed` | **G2** approve the reviewed design + demo |
| 5 | Build, slice by slice | developer (`ags-build`) | design, test plan | code, `slice-n-report.md` | `building` -> `built` | - |
| 6 | Demo of the real build | conductor | the result | `feedback.md` | `built` (back to `building` per round) | **G3** feedback loop |
| 7 | Verify | conductor (`ags-verify`) | the repo | `verify-report.md` | `verified` | - |
| 8 | QA | tester, mode qa | everything | `qa-results.md` | `qa-done` | - |
| 9 | Independent review #2 | **reviewer agent**, mode final | spec, code, tests, reports | `review-final.md`, `ac-trace.md` | `final-reviewed` | **G4** accept with your test script |
| 10 | Close | conductor (`ags-close`) | everything | `handoff.md`, tracker, docs | `closed` | - |
Also legal: `parked` and `cancelled` (both terminal). A finding sends the stage **back** to the stage that redoes the work (any earlier stage is legal); skipping forward past review #1 is refused for standard and risky changes.

What the hooks enforce, by stage: application code can be edited **only** in `building`, with no owner gate pending and the approval written in `decisions.md`. Tests can be edited in `designed`, `test-planned`, `building`, `verified`. The baseline (preserve) tests are read-only from `design-reviewed` on. `locked-tests.txt` can be written only in `designed` / `test-planned`. Clearing an owner gate in `status.md` asks you.

## Kinds and effort (the conductor proposes, you may override; when unsure it takes the higher level)
| Effort | Meaning | Path |
|---|---|---|
| trivial | wording / text / colour token only, no logic, no data | no demo, no reviewer; you accept; verify still runs |
| small | one slice; no schema, no money/ledger/status, no redesign | short design note + test plan; no demo, no review #1; one reviewer pass at the end |
| standard | anything else | the full loop above |
| risky | money, ledger, invoice status, migrations, deletes, PDFs/printing | full loop + a second reviewer pass on the final review + a rehearsal of any migration on a copy of the real data |
A change touching money, ledger, status, migrations or IPC contracts can never be trivial or small.

| Kind | What is different |
|---|---|
| feature, fix | the standard path |
| **hotfix** (live data or money wrong now) | reproduction + a FAILING test first; you say "go"; build; verify; reviewer #2 after the fix; you accept; the full spec is written after the fix and before release; data-safety check; backup + rollback step (`ags-release`) |
| **refactor** (behaviour must not change) | the "spec" is the behaviour that must NOT change (preserve tests + invariants); gates G1 and G4 only; no demo; the reviewer diffs test expectations |
| chore | docs/config/tooling; small path |
| release | `ags-release`: you start it; ends with G5 "I install it at the shop" |

## The gates (always the same shape)
One message that starts with **"What you do next:"** (one plain sentence, with a default), then **Done** (what exists, where), **Decisions for you** (options, my recommendation, a business-language "what you lose", what happens if you say nothing) and the time it needs. Then the agent stops. Silence is not approval; an automatic message is not approval.
- **G0 check-in**: "what else do you want in this area? any requirement not written anywhere? any research I should use?" - at the start of every phase or cluster; inside a cluster you already checked in on it is folded into G1.
- **G1** you read my understanding (acceptance criteria, measured facts, open questions) and your test script draft. You can add or change requirements; the spec gets a new version. "G1 approved" is written in `decisions.md`.
- **G2** you see the small demo (a clickable mockup with real-looking data, usually two options, each with a "why" and a "what you lose"), the design and the plan, **after reviewer #1 has checked them**. You add your own UI/UX research; we iterate until you approve. Logged in `decisions.md` and the tracker's Approvals log. The Jama | Maal side-by-side layout is frozen and not part of any demo. Hooks refuse code edits until the approval line exists.
- **G3** you see the real result (screenshots or a walkthrough) and give feedback; each round is logged and implemented; repeat until you accept.
- **G4** you accept, following `uat.md` (5-10 steps: do this, you should see that). Then the conductor asks whether to commit (never push or tag without a direct instruction).
- **G5** (release only) you install at the shop after backing up `erp.db`.

## Definition of Ready (before the first line of code)
Spec approved (G1), design + demo approved (G2; standard and risky changes only - small and refactor changes need only G1) and written in `decisions.md`, test plan reviewed (#1), your test script drafted, no owner question open.

## Change control (a new requirement arrives mid-way)
Before G1: add it to the spec. After G1: the conductor writes an impact note (criteria, slices, tests, demo affected) and you choose "add now" or "new change". What it invalidates: after G1 -> the analysis only; after design -> design, demo, test plan, review #1, G2; during build -> the affected slices and their tests; after G3 -> the demo and your test script. The stage goes back to the stage that redoes the work; `decisions.md` records why. Only one change is active at a time (`.delivery/ACTIVE`); another is parked (`parked`) until you want it.

## Defects and loops
| Root cause of a finding | Goes to |
|---|---|
| code | developer (same slice), then verify and re-check the finding |
| design | architect; G2 again if scope or demo changed |
| spec (wrong or ambiguous criterion) | analyst; G1 again |
| test (wrong or weak) | tester; a locked test changes only here, with a note in `decisions.md` |
Maximum **3** fix cycles per finding, then it comes to you with the evidence. Questions between stages are written down (max 2 rounds), then they come to you. A review file that is missing, has no verdict or says `status: partial` is a failed run: re-run once, then tell you.

## Resuming and context
Because every stage writes a file, you can `/clear` at any gate and type `/ags-deliver continue` (the conductor offers it only when the conversation is long). It re-reads `status.md`, `decisions.md` and the stage's file, and invokes the next stage's skill again (skill text is not remembered across a clear). `status.md` is the source of the stage; the tracker row follows it.

## If `status.md` is damaged or missing
The stage can be rebuilt from the files that exist: `request.md` only = `intake`; + `spec.md` = `analyzed`; + `design.md` = `designed`; + `test-plan.md` = `test-planned`; + `review-design.md` = `design-reviewed`; any `slice-n-report.md` = `building`; + `verify-report.md` = `verified`; + `qa-results.md` = `qa-done`; + `review-final.md` = `final-reviewed`; + `handoff.md` = `closed`. Ask the conductor to "rebuild status.md for CHG-nnn"; it writes the stage it finds and asks you which gate you last answered. `harness:check` reports a status file that is missing, has an illegal stage or a bad date.

## Learning loop
Gaps found while working go to `.delivery/skill-feedback.md` the moment they are hit, flaky suites to `.delivery/flakes.md`. At close they are triaged; the `ags-improve` skill (you start it) patches the harness with evidence, bumps the version and writes the changelog. Structural changes (new agent, new gate) are proposed to you, never applied silently.
