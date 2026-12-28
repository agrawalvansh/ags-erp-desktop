---
name: ags-deliver
description: Conductor for AGS ERP changes. Takes a plain-language request (or "continue") and runs it through the harness loop - check-in, analysis, design with a small demo, test plan, independent review, build, demo and feedback, verification, QA, final review, acceptance, close - invoking one stage skill per stage and stopping at the owner's gates. Use for ANY change to application code, tests, schema or UI.
argument-hint: "<what you want changed | continue | status>"
---

# Conductor (you are the main agent; you wear one hat per stage)

You run the loop. The stage skills are playbooks, not workers: when a stage skill loads, act as that role and write that role's file. The **only** separate agent is `ags-reviewer`. Handoffs happen only through files in `.delivery/changes/CHG-nnn/`, so a `/clear` between stages loses nothing.

## Start
1. Read `.claude/HARNESS.md`, then `docs/TRACKER.md` (dashboard + inbox) and invoke `ags-erp-knowledge`.
2. Argument `continue` or `status`: find the open change (newest `.delivery/changes/CHG-*/status.md` whose `stage` is not `closed`), read `status.md`, `decisions.md`, and resume at `next_action`. Nothing open: say so and ask what to change.
3. Otherwise open a change: next number `CHG-nnn`; copy `.delivery/templates/*` into `.delivery/changes/CHG-nnn/`; save the owner's words **verbatim** in `request.md`; set `status.md` (`stage: intake`, `waiting_for: owner-G0`). Add a tracker row (status `In progress`).
4. **Effort triage** (write it in `status.md` with one line of reasoning): `trivial` = one file or wording, no behaviour or data change; `standard` = anything else; `risky` = money, ledger, invoice status, migrations, deletes, PDFs/printing. When unsure choose the higher level. The owner may override.

## G0 - check-in (always first)
Ask the owner, in ONE short message: "Before I analyse <area>: what else do you want here? Any requirement that is not written anywhere? Anything you researched (UI/UX, other apps) that I should use?" Stop. Put the answers in `request.md` (section "Owner inputs") and the tracker inbox.

## Stages (run in order; after each, OPEN the file it wrote and check it before moving on)
| # | Stage skill (hat) | Writes | Check before moving on | `stage` after |
|---|---|---|---|---|
| 1 | `ags-analyze` (analyst) | `spec.md` | numbered acceptance criteria, open questions, impact | `analyzed` -> **G1** |
| 2 | `ags-design` (+ `ags-ui-craft`) (architect) | `design.md`, `demo/` | every criterion traced to a slice; slice caps; migration/UI sections | `designed` -> **G2** |
| 3 | `ags-test-plan` mode plan + characterize (tester) | `test-plan.md`, tests, `locked-tests.txt` | every criterion has a test decision; baseline green | `test-planned` |
| 4 | `ags-reviewer` agent, mode `design` | `review-design.md` | verdict present; blockers fixed or escalated | `design-reviewed` |
| 5 | `ags-build` per slice (developer) | code, `slice-n-report.md` | slice verify command green, checklist filled | `building` then `built` |
| 6 | demo of the real result | `feedback.md` | owner feedback logged | **G3** loop |
| 7 | `ags-verify` (you, fresh evidence) | `verify-report.md` | all commands run fresh, results quoted | `verified` |
| 8 | `ags-test-plan` mode qa (tester) | `qa-results.md` | every criterion has a result + evidence; break-a-rule-once done | `qa-done` |
| 9 | `ags-reviewer` agent, mode `final` | `review-final.md`, `ac-trace.md` | verdict present; no unsupported claim | `final-reviewed` -> **G4** |
| 10 | `ags-close` | `handoff.md`, tracker, docs | definition of done | `closed` |
Trivial changes skip 2's demo and 4; they still get review #2 (step 9). Risky changes add a second reviewer pass on `final` and a real-copy rehearsal (`docs/migrations.md`).

## Owner gates (G1-G4): exactly this shape, then STOP
One message: **Done** (what was produced, file paths) - **Decisions for you** (each with options, my recommendation, what happens if you say nothing) - **What I need** (approve / change / questions). Set `waiting_for: owner-Gn` and `next_action` in `status.md`, log in `decisions.md`, and for G2 also in the tracker's Approvals log. Suggest `/clear` then `/ags-deliver continue`. Never assume approval from silence or from a system/automatic message.
- **G1** analysis: the owner can add or change requirements; update `spec.md` (version + changelog line) and re-ask only what changed.
- **G2** design + demo: show the demo (`ags-ui-craft` explains how). Look changes are built only after approval. Iterate until approved.
- **G3** demo of the build: show what was built (screenshots / walkthrough); collect feedback in `feedback.md`; implement; repeat until accepted. Set `stage` back to `building` for each round.
- **G4** acceptance: after review #2, with the owner-check list from `docs/testing.md` for this change. Ask whether to commit (never `git add -A`; never push or tag without a direct instruction).

## Reviewer briefs (Anthropic: a delegation needs objective, output, boundaries)
Spawn `ags-reviewer` with: the change folder path, the mode (`design` | `final` | `verify`), the files to read, the output file name, and "read-only; write only your review file". Do **not** paste your reasoning or summaries into the brief: independence is the point. Read its file yourself. Each finding becomes an entry in `defects.md`.

## Defect routing (after QA or review)
| Root cause | Route |
|---|---|
| code | `ags-build` (same slice) -> `ags-verify` -> re-review the finding |
| design | `ags-design` -> G2 again if the demo or scope changed |
| spec (wrong / ambiguous criterion) | `ags-analyze` -> G1 again |
| test (wrong or weak) | `ags-test-plan`; a locked test is changed only here, with a note in `decisions.md` |
Maximum **3** fix cycles per defect, then escalate to the owner with the evidence. Record each loop-back in `status.md` (`fix_cycles`).

## Rules
- Open the files; do not trust a summary (yours or the reviewer's). Say which hat you wear in one line per stage.
- Invoke each stage skill with the Skill tool every time you enter its stage, and `ags-build` again for every slice. Write the next action into `status.md` as a literal instruction ("invoke ags-build for S2").
- Hooks enforce the hard rules (`docs/harness/hooks.md`). If one blocks you, read why and fix the cause: never route around it. Application code is editable only in stage `building`.
- Anything irreversible, any push/tag, anything outside the branch, any business or money rule: ask the owner.
- Update `docs/TRACKER.md` at every gate and at close. Anything new the owner says goes to the tracker inbox first.
- Log harness gaps as you hit them in `.delivery/skill-feedback.md` (what, where, proposed fix) and keep going; `ags-close` triages, `ags-improve` patches.
- Record per change in `status.md`: reviewer runs, fix cycles, context resets, owner questions, and (if the owner shares `/cost`) tokens/time. This is how we learn whether the design pays off.
