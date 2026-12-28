# AGS harness

**Version:** 1.0.0

**Status:** v1 built on branch `feat/harness-v1`; under independent review, then owner review. Not yet published to `main`.

A skills-first agentic delivery process for the AGS ERP desktop app: one main agent wears each role's hat through a stage skill, hands off through files, stops at the owner's gates, and calls ONE separate agent (the independent reviewer) twice per change. Hooks enforce the hard rules.

**Start here: `docs/harness/README.md`** (what it is, how a change flows, every agent, skill and hook explained).

## Map
| What | Where |
|---|---|
| Conductor + stage skills (the roles' hats) | `.claude/skills/ags-deliver`, `ags-analyze`, `ags-design`, `ags-ui-craft`, `ags-test-plan`, `ags-build`, `ags-verify`, `ags-close`, `ags-improve` |
| App knowledge for every stage | `.claude/skills/ags-erp-knowledge` (+ `references/`) |
| The one separate agent | `.claude/agents/ags-reviewer.md` (procedure: skill `ags-review`) |
| Hooks (hard rules) | `.claude/hooks/*.js`, wired in `.claude/settings.json`, tests in `.claude/hooks/tests/`, frozen-migration manifest `.claude/hooks/frozen.json` |
| Working folder per change | `.delivery/changes/CHG-nnn/` (templates in `.delivery/templates/`) |
| Live board | `docs/TRACKER.md` |
| Checks | `npm run harness:check` (structure, docs, secrets, frozen manifest) · `npm run test:harness` (hook tests) |
| Rules the app must keep | `.claude/CLAUDE.md`, `.claude/skills/ags-erp-knowledge/references/invariants.md` |

## How to use it
Say what you want changed, or type `/ags-deliver <what you want>`. To resume: `/ags-deliver continue`. Details: `docs/harness/how-to-use.md`.

## Changing the harness
Gaps go to `.delivery/skill-feedback.md`; `ags-improve` patches with evidence, bumps this version, updates `docs/harness/` and `docs/harness/changelog.md`.
