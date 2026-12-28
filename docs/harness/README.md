# The AGS harness - start here

**Version 1.0.0** (see [changelog](changelog.md)). This guide explains the whole harness in plain language. Read this page first; then open the others as you need them. Every agent, skill and hook has a section, and a script (`npm run harness:check`) fails if one is missing, so this guide cannot drift from the files.

## What it is, in one paragraph
The harness is the way every change to the AGS ERP app is made from now on: a fixed loop of **analyse -> design (with a small demo) -> test plan -> independent review -> build -> demo and feedback -> verify -> QA -> independent review -> accept -> close**. One main AI agent does the work, wearing a different "hat" at each stage (analyst, architect, tester, developer) by loading a **skill** (a written playbook). Everything it produces is written to files in `.delivery/changes/CHG-nnn/`, so work survives a break or a `/clear`. **You** are asked at fixed **gates** (G0 to G4). **One separate agent, the reviewer**, checks the work twice with a fresh mind. **Hooks** (small scripts) physically block the dangerous things: editing code outside an open change, touching the live database, editing shipped migrations, editing the baseline tests, creating tags.

## How a change flows

```
 you ask for a change
        |
   G0 check-in  --- "what else do you want here? anything not written anywhere?"
        |
   analyst hat  --> spec.md (acceptance criteria)      --> G1: you review, add requirements
        |
   architect hat --> design.md + small demo             --> G2: you review the demo, add UI/UX research, approve
        |
   tester hat   --> test-plan.md, characterization tests (locked), red tests for new criteria
        |
   REVIEWER #1 (separate agent, fresh context) checks design + test plan
        |
   developer hat --> builds slice by slice, test first
        |
   demo of the real result                              --> G3: your feedback, we repeat until you accept
        |
   conductor runs the checks itself (npm test, lint, builds, suites)  --> verify-report.md
        |
   tester hat (QA) --> qa-results.md (every criterion with evidence, safety rules broken once to prove tests catch them)
        |
   REVIEWER #2 (separate agent) checks spec compliance, then code quality
        |
   G4: you accept (plus your own checks)  -->  close: handoff, tracker, docs, lessons
```

## The roles at a glance
| Role | Runs as | One-line job |
|---|---|---|
| Conductor | skill `ags-deliver` (main agent) | runs the loop, asks you at the gates, runs the checks itself, keeps the tracker |
| Analyst | skill `ags-analyze` | turns your words into measured facts and numbered acceptance criteria |
| Architect | skills `ags-design`, `ags-ui-craft` | designs the change, cuts it into slices, builds the small demo |
| Tester | skill `ags-test-plan` | decides reuse/edit/create for every test, pins today's behaviour, checks the result |
| Developer | skill `ags-build` | builds one slice at a time, test first |
| Reviewer | **separate agent** `ags-reviewer` (skill `ags-review` is its procedure) | independent check, read-only, different model, fresh context |
Why only one separate agent, and what that costs: [roles-and-agents.md](roles-and-agents.md).

## What you will see and do
- You talk normally ("change X"), or type `/ags-deliver <what you want>`; `/ags-deliver continue` resumes.
- At each gate you get ONE message: what was done, the decisions you need to make (with a recommendation), and what happens if you say nothing. You approve, change, or add requirements. Nothing visual is built before you approve the demo. Nothing is pushed or tagged without your direct word.
- `docs/TRACKER.md` is the live board: items, your approvals, decisions, the release board.

## The rest of this guide
| File | Read it for |
|---|---|
| [process.md](process.md) | every stage and gate in detail, effort levels, defect routing |
| [roles-and-agents.md](roles-and-agents.md) | the six roles, the reviewer agent, the cost reasoning |
| [skills.md](skills.md) | one section per skill |
| [hooks.md](hooks.md) | one section per hook: what it blocks, why, how it is tested |
| [rules.md](rules.md) | the rules every stage obeys |
| [files-and-folders.md](files-and-folders.md) | what lives where |
| [how-to-use.md](how-to-use.md) | commands and words for starting, resuming, giving feedback, fixing the harness |
| [research.md](research.md) | what the design is based on and how far to trust it |
| [changelog.md](changelog.md) | versions |
| [reviews/](reviews/README.md) | the independent reviews of the harness and how each finding was handled |

## Honest limits (v1)
- No controlled benchmark proves one-agent-plus-skills beats several agents for work like this; the design follows official guidance, evidence about hand-off failures, and your own ServiceNow experience. The harness records cost and fix cycles per change so we can check it, and `ags-improve` changes it if the evidence says so ([research.md](research.md)).
- Hooks guard the Edit, Write and Bash tools. A deliberately written shell command can still go around them; `npm run harness:check` (frozen migrations) and the reviewer are the backstop ([hooks.md](hooks.md)).
- The hook wiring in `.claude/settings.json` is verified at the start of a new session (the session-start message appears). The hook scripts themselves are tested here (`npm run test:harness`).
