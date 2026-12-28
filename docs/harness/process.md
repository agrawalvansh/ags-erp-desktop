# Process - every stage and gate

The loop is run by the conductor skill [`ags-deliver`](../../.claude/skills/ags-deliver/SKILL.md). The state of a change is the front matter of `.delivery/changes/CHG-nnn/status.md`: `stage`, `waiting_for` (which owner gate, if any) and `next_action` (a literal instruction). A session-start hook prints it, so a new session knows where it stands.

## Stages (in order)
| # | Stage | Who (hat / agent) | Reads | Writes | `stage` afterwards | Your gate |
|---|---|---|---|---|---|---|
| 0 | Intake + effort triage | conductor | your words | `request.md`, `status.md`, tracker row | `intake` | **G0** check-in |
| 1 | Analysis | analyst (`ags-analyze`) | request, code, tests, To-Do | `spec.md` | `analyzed` | **G1** review analysis |
| 2 | Design + small demo | architect (`ags-design`, `ags-ui-craft`) | spec, code | `design.md`, `demo/` | `designed` | **G2** approve design + demo |
| 3 | Test plan + characterization | tester (`ags-test-plan`) | spec, design, existing tests | `test-plan.md`, tests, `locked-tests.txt` | `test-planned` | - |
| 4 | Independent review #1 | **reviewer agent**, mode design | design, test plan | `review-design.md` | `design-reviewed` | - |
| 5 | Build, slice by slice | developer (`ags-build`) | design, test plan | code, `slice-n-report.md` | `building` -> `built` | - |
| 6 | Demo of the real build | conductor | the result | `feedback.md` | `built` (back to `building` per round) | **G3** feedback loop |
| 7 | Verify | conductor (`ags-verify`) | the repo | `verify-report.md` | `verified` | - |
| 8 | QA | tester, mode qa | everything | `qa-results.md` | `qa-done` | - |
| 9 | Independent review #2 | **reviewer agent**, mode final | spec, code, tests, reports | `review-final.md`, `ac-trace.md` | `final-reviewed` | **G4** accept |
| 10 | Close | conductor (`ags-close`) | everything | `handoff.md`, tracker, docs | `closed` | - |

Application code can be edited **only** while `stage: building` (hook). Tests can be edited in `test-planned`, `building`, `verified`; locked baseline tests only before `design-reviewed`.

## The gates (always the same shape)
One message with: **Done** (what exists, where) - **Decisions for you** (options, a recommendation, the consequence of silence) - **What I need** (approve / change / questions). Then the agent stops. Silence is not approval; an automatic message is not approval.
- **G0 check-in** (start of every change, phase and cluster): "what else do you want in this area? any requirement not written anywhere? any research I should use?" Your answers go into the request, the tracker inbox and the analysis.
- **G1** you read the analysis: acceptance criteria, measured facts, open questions. You can add or change requirements; the spec gets a new version.
- **G2** you see the **small demo** (a clickable mockup with real-looking data, usually two options) and the design. You add your own UI/UX research; we iterate until you approve. The approval is logged in the tracker's Approvals log. The Jama | Maal side-by-side layout is frozen and is not part of any demo.
- **G3** you see the real result (screenshots or a walkthrough) and give feedback; each round is logged and implemented; repeat until you accept.
- **G4** you accept, together with the owner-check list for this change (in `docs/testing.md`). Then the conductor asks whether to commit (never push or tag without a direct instruction).

## Effort levels (the conductor chooses; you may override)
| Level | Meaning | Path |
|---|---|---|
| trivial | one file or wording, no behaviour or data change | skips the demo and review #1; still gets review #2 |
| standard | anything else | the full loop |
| risky | money, ledger, invoice status, migrations, deletes, PDFs/printing | the full loop + a second reviewer pass on the final review + a rehearsal of any migration on a copy of the real data |
When unsure the conductor takes the higher level.

## Defects and loops
| Root cause of a finding | Goes to |
|---|---|
| code | developer (same slice), then verify and re-check the finding |
| design | architect; G2 again if scope or demo changed |
| spec (wrong or ambiguous criterion) | analyst; G1 again |
| test (wrong or weak) | tester; a locked test changes only here, with a note in `decisions.md` |
Maximum **3** fix cycles per finding, then it comes to you with the evidence. Questions between stages are written down (max 2 rounds), then they come to you.

## Resuming and context
Because every stage writes a file, you can `/clear` at any gate and type `/ags-deliver continue`. The conductor re-reads `status.md`, `decisions.md` and the stage's file, and invokes the next stage's skill again (skill text is not remembered across a clear).

## Learning loop
Gaps found while working go to `.delivery/skill-feedback.md` the moment they are hit. At close they are triaged; the `ags-improve` skill patches the harness with evidence, bumps the version and writes the changelog. Structural changes (new agent, new gate) are proposed to you, never applied silently.
