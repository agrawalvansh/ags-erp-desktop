# The AGS harness - start here

**Version 1.2.0** (see [changelog](changelog.md)). This guide explains the whole harness in plain language. Read this page first; then open the others as you need them. Every agent, skill and hook has a section, and a script (`npm run harness:check`) fails if one is missing, so this guide cannot drift from the files.

## Your five moments (this is all you have to do)
1. **Tell me what you want** (in your own words). I confirm in one line how much work and how many questions to expect.
2. **Check what I understood** (gate G1): a short list of what the change must do, in plain words. Add anything that is missing.
3. **Choose between pictures** (gate G2): a small demo, usually two options, after an independent reviewer has already checked the plan. You say which one, or what to change.
4. **Try the real thing** (gates G3, G4): I show the result, you follow a short test script I wrote for you ("do this, you should see that"), tell me what to change, and say "accept" when it is right.
5. **Install** (only for a release, gate G5): I tell you what to back up first, you install it at the shop, and I tell you how to go back if needed.

### What changes for you in 1.2
- **Almost nothing at the five moments.** For a *clean-up* change ("same behaviour, less code") you get one extra question at the start: how small is small enough. I propose a target from a measurement; you approve or change it. You are also asked once whether I may make local save-points (commits) per step; I never push.
- **At the end you get one plain table:** files and lines before and after, tests before and after (and the coverage percentage, or "not measured yet"), and what was left duplicated on purpose.
- **Words you may meet:** a *characterization test* is a test that records what the app does today, so a clean-up cannot change it by accident; a *shrink* is "same behaviour, fewer lines"; a *craft pack* is a short rulebook (code, UI, backend, integration, tests) that the AI loads for the part of the app it is working on.
- **A new command for the AI's own lines:** `node .claude/skills/ags-code-craft/scripts/size-report.js` prints current line counts and the customer/supplier twin pairs, so a "this is smaller" claim can be checked.
Between these moments the harness works on its own. It asks you nothing else, and nothing is pushed, tagged or installed without your direct word.

## What it is, in one paragraph
The harness is the way every change to the AGS ERP app is made from now on: a fixed loop of **analyse -> design (with a small demo) -> test plan -> independent review -> your approval -> build -> demo and feedback -> verify -> QA -> independent review -> accept -> close**. One main AI agent does the work, wearing a different "hat" at each stage (analyst, architect, tester, developer) by loading a **skill** (a written playbook). Everything it produces is written to files in `.delivery/changes/CHG-nnn/`, so work survives a break or a `/clear`. **One separate agent, the reviewer**, checks the work twice with a fresh mind. **Hooks** (small scripts) block the dangerous accidents: editing code outside an approved change, touching the live database, editing shipped migrations, editing the baseline tests, creating tags.

## How a change flows

```
 you ask for a change   (kind: feature / fix / hotfix / refactor / chore; effort: trivial / small / standard / risky)
        |
   analyst hat  --> spec (acceptance criteria) + your test script   --> G1: you check what I understood, add requirements
        |
   architect hat --> design + small demo (illustrative)
        |
   tester hat   --> test plan, tests that pin today's behaviour (locked), tests for the new behaviour (red)
        |
   REVIEWER #1 (separate agent, fresh context): your request vs the criteria, design, demo notes, test plan
        |                                                            --> G2: you approve the reviewed design + demo
   developer hat --> builds slice by slice, test first (code can only be edited from here, after G2 is recorded)
        |
   demo of the real result                                          --> G3: your feedback, repeat until you accept
        |
   conductor runs the checks itself (npm test, lint, build, suites, harness check)  --> verify report
        |
   tester hat (QA): every criterion with evidence; safety rules broken once to prove their tests catch them
        |
   REVIEWER #2 (separate agent): spec compliance, then code quality
        |                                                            --> G4: you accept using your test script
   close: handoff, tracker, docs, lessons            (release: ags-release, G5 = you install at the shop)
```

## The roles at a glance
| Role | Runs as | One-line job |
|---|---|---|
| Conductor | skill `ags-deliver` (main agent) | runs the loop, asks you at the gates, runs the checks itself, keeps the tracker |
| Analyst | skill `ags-analyze` | turns your words into measured facts, numbered criteria and your test script |
| Architect | skills `ags-design`, `ags-ui-craft` | designs the change, cuts it into slices, builds the small demo |
| Tester | skill `ags-test-plan` | decides reuse/edit/create for every test, pins today's behaviour, checks the result |
| Developer | skill `ags-build` | builds one slice at a time, test first |
| Reviewer | **separate agent** `ags-reviewer` (procedure: skill `ags-review`) | independent check, read-only, different model, fresh context |
| Release | skill `ags-release` (you start it) | backup, rehearsal, build, smoke, release notes, rollback plan |
Why only one separate agent, and what that costs: [roles-and-agents.md](roles-and-agents.md).

## The rest of this guide
| File | Read it for |
|---|---|
| [process.md](process.md) | every stage and gate, lanes (trivial/small/standard/risky, hotfix, refactor), change control, defect routing |
| [roles-and-agents.md](roles-and-agents.md) | the roles, the reviewer agent, the cost reasoning |
| [skills.md](skills.md) | one section per skill (including the five craft packs) |
| [skill-writing-guide.md](skill-writing-guide.md) | how to write or change a skill: rules, checklist, template, sources |
| [hooks.md](hooks.md) | one section per hook and the permission rules: what they block, why, how they are tested |
| [rules.md](rules.md) | the rules every stage obeys |
| [files-and-folders.md](files-and-folders.md) | what lives where |
| [how-to-use.md](how-to-use.md) | words and commands for starting, resuming, giving feedback, parking, fixing the harness |
| [research.md](research.md) | what the design is based on and how far to trust it |
| [changelog.md](changelog.md) | versions |
| [reviews/](reviews/README.md) | the independent reviews of the harness and how each finding was handled |

## Honest limits (v1.2.0)
- **Hooks stop accidents and a forgetful agent. They do not stop a determined or prompt-injected one.** The agent writes `status.md` and `decisions.md` itself; the owner prompts (clearing a gate, changing effort/kind, moving a change back), the dated maintenance marker for edits to the harness's own files, the frozen-migration check against git, and the reviewers are the extra walls. A command that writes a file through a program (`sed -i`, a script) is not seen as an edit, and the agent and skill files could be changed by a program too. The Read tool has no hook (only permission rules for the two database locations).
- **Skills and craft packs guide the AI; they do not force it.** An agent can still skip a rule in a skill. What is enforced is only what a hook or `npm run harness:check` checks (no tags, no pushes unasked, frozen migrations, locked tests, the refactor report rows, version strings). So the packs raise the usual quality but cannot guarantee identical output every time; the reviewer agent, the slice-report rows and the size report are how a miss gets caught, and `.delivery/skill-feedback.md` is where it is recorded.
- **No controlled benchmark** proves one agent plus skills beats several agents for work like this; the design follows official guidance, evidence about hand-off failures, and your own ServiceNow experience. The harness records cost and fix cycles per change so we can check ([research.md](research.md)).
- **Verified live** on this Windows machine by two independent reviewer runs: the hook wiring works (`shell: bash`, `$CLAUDE_PROJECT_DIR`, spaces in the path); Edit/Write/Bash hooks fire; the failure hook fires on a failing command; the reviewer agent's `agent_type` reaches the hooks and its Bash limit refuses `curl`, `sed` and `od`; the deny rules are loaded. **Not yet verified:** how an "ask" prompt behaves when auto mode is on, the PowerShell tool live (only tested with simulated input), `onFailure: block`, and the exact path syntax of the live-folder permission rule (check `/permissions` in a new session). The first real change is the proof.
- **Not built yet (planned):** `npm run verify`, the generated test matrix, the design contract files and tokens file (the first UI slice creates them), a Stop hook, an approval log, web-fetch domain rules.
