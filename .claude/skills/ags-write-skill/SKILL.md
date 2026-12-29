---
name: ags-write-skill
description: Writes a new harness skill, or improves an existing one, using the project's skill-writing guide - interview, gap check, three evaluations, smallest draft, checklist, fresh-agent test. Use when the owner asks to add, rewrite, split or audit a skill or craft pack. Started by the owner only.
argument-hint: "<new skill idea | existing skill name> [audit]"
disable-model-invocation: true
---

# Write or improve a skill (owner-started)

The guide `docs/harness/skill-writing-guide.md` holds the rules and the reasons; this skill is the procedure. Read the guide's sections 4, 5 and 8 before drafting. A skill changes how every later change is run, so a short, tested skill beats a long one.

## Rules that must survive
- **Close a real gap only.** Write down what goes wrong without the skill first; a skill without a measured gap is guesswork that costs context in every session.
- **A rule with no exceptions is a hook, not a paragraph.** Prose can be ignored; if the owner wants it enforced, say so and propose the hook as a separate change.
- **Editing `.claude/skills/ags-*` and the agent file asks the owner** (hook). Do not write the maintenance marker yourself; the owner decides.
- **Nothing is published or pushed.** Commit locally only if the owner said to, by explicit paths, without tags.

## Steps
1. **Interview (at most 5 questions, most important first).** What should it enable? Which words will the owner use to ask for it? What must the output look like? Who loads it (a stage hat, the reviewer agent, only the owner)? What near misses exist?
2. **Find the gap.** For an existing skill read it plus `.delivery/skill-feedback.md` and the latest review. For a new one run the task once without the skill (a fresh agent, no hints) and write the failures in 3-5 bullets.
3. **Write three evaluations**: a realistic request and what a good result must contain. Save them next to the draft in the change or review folder, not inside the skill.
4. **Draft the smallest skill** from the template in guide section 9. Put the rules that must survive first, each with its reason. Put detail in `references/` (one topic per file, linked from `SKILL.md` with a "read when" line). If an agent will preload the skill, the checklist stays in `SKILL.md`.
5. **Run the checklist** (guide section 8) box by box and fix each "no". Check names and links with `npm run harness:check`.
6. **Test with a fresh agent** that has not seen your reasoning: give it the evaluation requests with the skill (and, for a new skill, without it). Read *how* it used the files, not only the result. Fix causes in general terms; do not add a rule for one example.
7. **Document it**: entry in `docs/harness/skills.md`, changelog line, version bump (the check requires all three).
8. **Report to the owner**: the gap, what changed, evaluation results with and without the skill, checklist failures left open and why. Say plainly what was not tested.

## Check yourself
Re-read the draft as the model that will load it: could any paragraph be deleted without changing behaviour? Does the first screen contain everything that must survive a context compaction? If a script was added, does it handle its own errors?
