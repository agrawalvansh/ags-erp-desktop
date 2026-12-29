# Skill-writing guide

How to write (or change) a skill for this project so that it triggers when it should, costs little context, and makes the AI's output better. It combines the official Anthropic guidance, the Claude Code skills documentation, and the two installed plugins (`skill-creator` and `plugin-dev:skill-development`). Where they disagree, this page says which rule wins and why. Sources and how far each was verified are at the end.

Contents: [1. Is it a skill?](#1-is-it-a-skill) · [2. The ten steps](#2-the-ten-steps) · [3. Frontmatter](#3-frontmatter) · [4. Description recipe](#4-description-recipe) · [5. Body rules](#5-body-rules) · [6. Files and folders](#6-files-and-folders) · [7. Rules specific to this harness](#7-rules-specific-to-this-harness) · [8. Checklist](#8-checklist) · [9. Template](#9-template) · [10. Where the sources disagree](#10-where-the-sources-disagree) · [11. Sources](#11-sources)

## 1. Is it a skill?

Put each piece of guidance in the cheapest place that still works:

| It is... | Put it in | Why |
|---|---|---|
| A rule with **no exceptions** (never tag, never edit a shipped migration) | a **hook** or a `permissions.deny` rule, plus one line of explanation | Prose can be ignored; the harness cannot be. Anthropic's own advice: "if a rule must always hold, move it into a hook". |
| A **measurement** (line counts, duplicate files, coverage) | a **script** the checks run | A number beats an opinion. |
| A short fact the AI cannot find by reading the repo (the exact test command, a trap) | `CLAUDE.md` (kept short, always loaded) | Everything in it is paid for in every session. |
| A **procedure or playbook** used by one stage or one kind of task | a **skill** | Only its name and description are always loaded; the body loads when needed. |
| Deep detail for a skill (one topic per file) | the skill's `references/` folder | Loaded only when the task needs that topic. |
| Work that needs a **fresh, independent context** or a different model (the reviewer) | an **agent** | A skill runs in the same conversation and shares its bias. |

If the first answer is "I would just tell the AI to remember it", it is probably not a skill.

## 2. The ten steps

1. **Collect real examples.** Write down 3-5 things the owner would actually say or do that should use the skill, and 2-3 near misses that should not. If you cannot, the skill is not ready to be written.
2. **Find the gap.** Run the task once *without* the skill. Note exactly what went wrong or what you had to explain (a wrong command, a missed rule, bloated output). The skill exists to close those gaps, nothing else.
3. **Write three evaluations** before the text: each is a realistic request plus what a good result must contain (for example "the design lists a measure-first step and a test that pins current behaviour"). Keep them in the change folder or next to the review.
4. **Draft the smallest skill that closes the gap.** Start from the template in section 9. Add only what the AI does not already know ("does this paragraph earn its tokens?").
5. **Run the checklist** (section 8) and fix every failed box.
6. **Test with a fresh agent** that has not seen your reasoning: give it the evaluation requests with the skill, and (for a new skill) without it. The skill must make a visible difference on the gap from step 2.
7. **Read how the agent used it, not only the result.** Did it read the files in the order you expected? Skip a reference? Re-read one file many times (move that content into `SKILL.md`)? Ignore a bundled file (delete it or point to it more clearly)?
8. **Iterate on the gap, not on the examples.** Fix the cause in general terms instead of adding a narrow rule for the test case. Remove what did not help.
9. **Document it** in `docs/harness/skills.md` (the harness check fails if a skill has no entry) and note why it exists in the changelog.
10. **Watch it in real use.** Log misses in `.delivery/skill-feedback.md`; the owner-started improve skill turns repeated misses into small patches. Re-run the evaluations after any change to a skill that matters.

For a model-invoked skill (one Claude may load by itself, not only by name) add a trigger test: about 20 realistic requests, half that should trigger it and half near misses that share words but should not; tune the description on part of them and confirm on the rest, so you do not overfit. Stage skills in this harness are invoked by the conductor by name, so they need precision, not this loop.

## 3. Frontmatter

Only `name` and `description` are needed. The rest is optional and several fields are Claude-Code-only.

| Field | Rule |
|---|---|
| `name` | Lowercase letters, digits and hyphens, at most 64 characters, matches the folder name. No "anthropic" or "claude". Prefix with `ags-` for harness skills. Prefer a name that says the activity (`ags-write-skill`, `ags-code-craft`). Anthropic's page prefers gerund names (`writing-skills`); the `ags-` prefix plus an activity noun is accepted here. |
| `description` | The trigger. At most 1,024 characters (the official limit; Claude Code allows up to 1,536 for description + `when_to_use` in its listing). Third person. What it does **and** when to use it, key use case first. No XML tags. |
| `disable-model-invocation: true` | For skills only the owner may start (release, improve, write-skill). Such a skill also cannot be preloaded into an agent. |
| `argument-hint` | Autocomplete hint such as `"<change folder> [mode]"`. Claude-Code-only: a skill uploaded to claude.ai or the API may reject keys outside `name, description, license, compatibility, metadata, allowed-tools` (reported by one fetch, unverified). |
| `allowed-tools` | Tools usable without a prompt while the skill runs. Give the least that works. In auto mode a classifier can still block a listed command. |
| `context: fork` + `agent` | Run the skill as a task in a subagent. Only for skills that are an explicit task; guidance-only skills return nothing useful this way. |
| `paths` | Glob patterns that activate the skill for matching files. |

Bad YAML does not fail loudly: the skill loads with no description and never triggers. Keep the opening `---` on line 1 and run `claude --debug` to see a parse error. (One fetch of the Claude Code skills page reported a `claude plugin validate .claude/skills` check from version 2.1.233 and a hard upload error for unknown keys on claude.ai; the independent reviewer did not find either on the page. Treat both as **unverified** until run.)

## 4. Description recipe

The description is the only thing Claude sees until it decides to load the skill, so it carries the whole trigger. A skill library can hold dozens of them, and the listing has a size budget (about 1% of the context window; the least-used descriptions are cut first). Short, specific and front-loaded wins.

Formula: **[What it does in one clause, with the key nouns]. Use when [the situations and phrases that call for it]. [One clause on what it is not for, if a near miss exists.]**

- Third person ("Reviews...", "Checks..."), never "I can" or "you can". The text is injected into a system prompt.
- Put the **key use case first**: it survives truncation.
- Use the words the owner really says ("invoice", "ledger", "demo", "G2") next to the formal ones.
- **Model-invoked** skills: be a little "pushy" ("Use whenever ... even if the user does not say ..."), because Claude under-triggers skills. **Stage skills called by name by the conductor**: be precise instead; a pushy description there makes them fire in the wrong stage.
- Do not summarise the workflow in the description. Claude may follow the summary and skip the body.

Good (the `ags-design` description in this repo, shortened): `Writes the design for an approved spec - approach, slices, backend and migration changes, UI spec with a small demo, risks and decisions. Use after the owner approves the analysis (gate G1), and again when review or feedback changes the design.`

Bad: `Provides guidance for design.` (no trigger, no nouns), `Use this skill when you want to...` (second person, no content), a 600-character paragraph that retells the whole procedure.

## 5. Body rules

1. **Critical rules first.** After a context compaction only the first ~5,000 tokens of a recently used skill are re-attached (25,000 tokens shared by all skills). The rules that must survive go at the top; examples and detail go below or in references.
2. **Explain why, do not shout.** A rule with its reason ("Run the red test first so you know it can fail") is followed more intelligently than `ALWAYS`/`NEVER` in capitals. If you reach for capitals, add the reason instead. (Rules that truly cannot bend belong in a hook; see section 1.)
3. **Match strictness to fragility ("degrees of freedom").** Narrow bridge (a migration, a release step): exact commands, "do not change them". Open field (a code review, a design): goals and heuristics. Mixing the two is the usual mistake.
4. **One default, one escape hatch.** Do not list five alternatives; name the default and say when to use the other.
5. **Concrete beats abstract.** An input/output example conveys a format better than a paragraph of description. Use a fixed template only where the format really is fixed, and say "adjust as needed" elsewhere.
6. **Workflows as checklists.** For multi-step work give numbered steps the agent can copy and tick, with a **check-yourself step** ("run X; if it fails, fix and run again"). For destructive or batch work use plan, validate, then execute.
7. **Consistent terms.** One word per concept across the skill and its references (the harness already fixes: change, slice, gate, hat, criterion).
8. **Nothing that goes stale.** No "as of this month" statements in the main text; dated material goes in an "old patterns" section or in the changelog.
9. **Imperative voice** ("Run the test", "Write the report"). One role line ("You are the tester") is fine; long passages of "you should" are not.
10. **Lean.** Under 500 lines for the body (the official limit); stage skills here aim for 150 or less. Challenge every paragraph: the AI is already very capable, so spend tokens only on what it cannot know (this project's rules, traps, decisions).
11. **Scripts solve, they do not defer.** If a script exists, handle the errors inside it, justify every constant, use forward slashes in paths, and say whether the AI should *run* it or *read* it. Never assume a tool is installed; say how to install it, and ask the owner first if it is not on the approved list.

## 6. Files and folders

```
.claude/skills/<name>/
  SKILL.md          required: frontmatter + the body above
  references/       optional: one topic per file, read on demand
  scripts/          optional: run, not read
  assets/           optional: templates the output is built from
```

- **Link every reference from `SKILL.md`, one level deep**, with a line on *when* to read it ("tables and grids: read when a screen has a list"). A reference that links to another reference gets read halfway.
- A reference over ~100 lines starts with a table of contents.
- Each fact lives in one place: either `SKILL.md` or a reference, never both.
- **A skill preloaded into an agent (`skills:` in the agent file) injects `SKILL.md` only, not its references.** Anything the agent must have (checklists) goes in `SKILL.md`.
- Name files by what they hold (`tables-and-grids.md`), not `doc2.md`. Forward slashes everywhere, also on Windows.

## 7. Rules specific to this harness

- Harness skills are named `ags-*`. The owner-started ones (`ags-release`, `ags-improve`, `ags-write-skill`) set `disable-model-invocation: true`.
- Every skill needs an entry in `docs/harness/skills.md`; `npm run harness:check` fails otherwise. It also fails on an unknown `ags-*` name, a skill over the size limit, or a broken link.
- Editing `.claude/skills/ags-*` and the agent file **asks the owner** (hook), because a changed skill changes how every later change is run. Use the dated maintenance marker only when the owner has said so.
- A skill must never contradict `CLAUDE.md`, `docs/migrations.md` or a hook. If they disagree the code and the hook win and the gap goes in `.delivery/skill-feedback.md`.
- Hard safety rules (frozen migrations, no tags, no push) stay in hooks. A skill may explain them; it must not be the only thing that enforces them.
- Crafted knowledge ("craft packs": code, UI, backend, integration, test) follows the layout in section 6: a short `SKILL.md` with the rules and the pass/fail checklist, deeper per-topic references, each claim marked with its source or "(judgement)".
- After changing a skill, bump the harness version and add a changelog entry (`check-harness` requires it).

## 8. Checklist

Pass or fail, no score. Every "no" gets fixed or written down with a reason.

**Trigger**
- [ ] Description says what it does and when to use it, third person, key use case first, under 1,024 characters
- [ ] Includes the words the owner really uses
- [ ] Names a near miss it is not for (if one exists)
- [ ] Model-invoked: slightly pushy and tried on realistic requests. Stage skill: precise

**Content**
- [ ] The gap it closes is written down (step 2), and the skill contains nothing else
- [ ] Critical rules are in the first screen
- [ ] Each hard rule has its reason in the same line
- [ ] Strictness matches fragility; one default per choice
- [ ] Steps are numbered and end with a check-yourself step
- [ ] Consistent terms; no stale dates; no second-person passages
- [ ] Under 500 lines (stage skills: 150 or less)

**Files**
- [ ] Every reference is linked from `SKILL.md` with a "read when" line, one level deep, no duplicated text
- [ ] Anything a preloaded agent needs is in `SKILL.md`, not only in a reference
- [ ] Scripts handle errors, no unexplained constants, forward slashes, no uninstalled tools

**Harness**
- [ ] Entry in `docs/harness/skills.md`; changelog entry; version bumped
- [ ] `npm run harness:check` passes
- [ ] No rule that must always hold lives only in the skill
- [ ] Three evaluations exist and a fresh agent was tried

## 9. Template

```markdown
---
name: ags-<activity>
description: <What it does, key nouns first>. Use when <situations and phrases>. Not for <near miss>.
argument-hint: "<what the owner passes>"      # optional, Claude Code only
disable-model-invocation: true                # only for owner-started skills
---

# <Activity> (<role line, once>)

<One or two sentences: the goal and why it matters here.>

## Rules that must survive (read first)
- <Rule> - <reason in one clause>.
- <Rule> - <reason>.

## Steps
1. <Verb-first step>.
2. <Step>. Read `references/<topic>.md` when <situation>.
3. Check yourself: <command or question>; if it fails, <what to do>, then repeat.

## Output
<The exact files or format, or "adjust to the task" where it is free.>

## References
- `references/<topic>.md` - read when <situation>.
```

## 10. Where the sources disagree

| Topic | Disagreement | Rule used here |
|---|---|---|
| Voice of the body | `plugin-dev` demands imperative only and never "you"; `skill-creator` and the official guide care about clarity and reasons, not grammar. | Description in third person (hard rule, because it is injected into a system prompt). Body imperative by default; one role line allowed. |
| Size | `plugin-dev`: 1,500-2,000 words; official: under 500 lines. | Use the official line limit; stage skills aim for 150 lines or less. |
| How "pushy" | `skill-creator`: make descriptions pushy because skills under-trigger. | Only for skills Claude loads by itself. Stage skills are called by name and stay precise. |
| Triggers in the description | `plugin-dev`: list quoted trigger phrases. | Use the owner's real words, but keep the description a sentence a person can read, not a keyword dump. |
| Evaluation | Official: at least three evaluations and a baseline; `skill-creator`: a full benchmark viewer and a 20-query trigger loop. | Three evaluations and a fresh-agent test always; the trigger loop only for model-invoked skills; the benchmark viewer is optional. |
| Model coverage | Official: test with Haiku, Sonnet and Opus. | The harness runs on one main model and one reviewer model; test the skill with both. |

## 11. Sources

Verification level: **full** = the page was fetched and read in full text; **summary** = the fetch tool returned a model summary of a long page; **search** = only search-result snippets were seen.

| Source | Level | Used for |
|---|---|---|
| [Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices) (Anthropic docs) | full | limits, description rules, progressive disclosure, workflows, evaluation-driven development, anti-patterns |
| [Skills in Claude Code](https://code.claude.com/docs/en/skills) | full (3 chunks) | frontmatter fields, listing budget, compaction behaviour, preloading, troubleshooting |
| [Subagents](https://code.claude.com/docs/en/sub-agents) | summary | the `skills:` preload (injects the skill text, not its references) |
| [Claude Code best practices](https://code.claude.com/docs/en/best-practices) | full except the last section | hooks versus prose, CLAUDE.md length, skills for procedures |
| [Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) | full | smallest high-signal context, just-in-time loading |
| `skill-creator` plugin (installed, `SKILL.md`) | full | explain why, pushy descriptions, trigger evals, eval loop |
| `plugin-dev:skill-development` (installed) | full | third-person trigger descriptions, imperative style, validation checklist |
| [Agent Skills: optimizing descriptions](https://agentskills.io/skill-creation/optimizing-descriptions) | search | train/validation split for trigger queries |

Not verified: the exact budget percentage may change between Claude Code versions; confirm with `/doctor` or `/skill-doctor`. Rules marked "judgement" elsewhere in the harness are this project's own decisions.
