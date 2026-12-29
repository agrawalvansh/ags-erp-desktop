# AGS harness

**Version:** 1.2.0

**Status:** v1.2.0, published to `main` on the owner's word (2026-12-29, no tag): v1.1.1 plus the skill-writing guide, five craft packs and the skill audit; two independent reviews and a confirming pass done. Still unproven in real use: the first real change is the test (tracker E1-5, `skill-feedback.md`).

A skills-first agentic delivery process for the AGS ERP desktop app: one main agent wears each role's hat through a stage skill, hands off through files, stops at the owner's gates, and calls ONE separate agent (the independent reviewer) twice per change. Hooks enforce the hard rules.

**Start here: `docs/harness/README.md`** (what it is, how a change flows, every agent, skill and hook explained).

## Map
| What | Where |
|---|---|
| Conductor + stage skills (the roles' hats) | `.claude/skills/ags-deliver`, `ags-analyze`, `ags-design`, `ags-ui-craft`, `ags-test-plan`, `ags-build`, `ags-verify`, `ags-close` |
| Owner-started skills | `ags-release` (build for the shop), `ags-improve` (patch the harness) |
| App knowledge for every stage | `.claude/skills/ags-erp-knowledge` (+ `references/`) |
| The one separate agent | `.claude/agents/ags-reviewer.md` (procedure: skill `ags-review`) |
| Hooks (hard rules) + permission rules | `.claude/hooks/*.js`, wired in `.claude/settings.json`, tests in `.claude/hooks/tests/`, frozen-migration manifest `.claude/hooks/frozen.json` |
| Working folder per change | `.delivery/changes/CHG-nnn/` (templates in `.delivery/templates/`); the active one is named in `.delivery/ACTIVE` |
| Live board | `docs/TRACKER.md` |
| Checks | `npm run harness:check` (structure, docs, secrets, frozen manifest) · `npm run test:harness` (hook tests) |
| Rules the app must keep | `.claude/CLAUDE.md`, `.claude/skills/ags-erp-knowledge/references/invariants.md` |

## How to use it
Say what you want changed, or type `/ags-deliver <what you want>`. To resume: `/ags-deliver continue`. Details: `docs/harness/how-to-use.md`.

## Changing the harness
Gaps go to `.delivery/skill-feedback.md`; `ags-improve` patches with evidence, bumps this version, updates `docs/harness/` and `docs/harness/changelog.md`.
