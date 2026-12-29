# Skill audit 1 (2026-12-29)

The 12 harness skills of v1.1.1 were checked against the [skill-writing guide](../skill-writing-guide.md). Measured with a small script (description length, body lines, second-person words, capital MUST/NEVER/ALWAYS, reason words) and by reading each file. This is a record of what was found and what was done; the independent reviews of v1.2.0 follow separately.

## Measured (before)
| Skill | Description chars | Body lines | "you/your" | Reason words | Notes |
|---|---|---|---|---|---|
| ags-analyze | 378 | 35 | 7 | 1 | role first, "use when" last |
| ags-build | 307 | 28 | 11 | 0 | iron laws without reasons; compaction claim wrong |
| ags-close | 242 | 17 | 1 | 0 | |
| ags-deliver | 419 | 59 | 23 | 2 | critical rules scattered; "you" count inflated by owner-facing message templates |
| ags-design | 314 | 27 | 6 | 1 | |
| ags-erp-knowledge | 323 | 14 | 1 | 0 | fine (reference pack) |
| ags-improve | 303 | 21 | 5 | 3 | |
| ags-release | 329 | 25 | 1 | 0 | |
| ags-review | 412 | 30 | 20 | 3 | |
| ags-test-plan | 426 | 37 | 7 | 0 | |
| ags-ui-craft | 348 | 34 | 1 | 2 | had no references |
| ags-verify | 392 | 20 | 1 | 1 | |
All descriptions were under the 1,024-character limit, all bodies far under 500 lines, no capital MUST/NEVER/ALWAYS shouting, all third person.

## Findings and what was done
| # | Finding | Action |
|---|---|---|
| 1 | The "when to use" part sat at the end of most descriptions, behind a role label ("Build stage (developer hat)"). The Claude Code listing truncates the longest descriptions first. | **Done**: all 12 rewritten key-use-case first, still precise (stage skills are called by name, so not "pushy"). Plain YAML scalars checked with a YAML parser (no `: ` inside). |
| 2 | Hard rules had no reasons (`ags-build` iron laws, `ags-test-plan` rules, `ags-close`). | **Done** for those three, plus `ags-review`; one clause each. |
| 3 | `ags-build` said skill text "is not kept after a context reset". The documented behaviour: after compaction the first ~5,000 tokens of each recent skill are re-attached, so rules must be near the top. | **Done**: wording corrected; the iron laws are already the first section. |
| 4 | `ags-deliver`'s critical rules were spread over 60 lines. | **Done**: a "Rules that must survive" block with reasons now opens the body. |
| 5 | Second-person count looked high (`ags-deliver` 23, `ags-review` 20). Reading the files: most hits are the role line, the owner-facing gate message template ("What you do next") and "you did not write this" in the reviewer brief. | **Not changed** (deliberate): those are addressed to the owner or are the one allowed role line. The conductor's header was reworded. |
| 6 | `ags-ui-craft` had a long checklist but no deeper material, so tables, forms, dialogs, state and formats were judged from taste. | **Done**: five references added; the checklist stays in `SKILL.md`. |
| 7 | No skill told the tester, architect or developer where minimal code, test or backend practice lives. | **Done**: five craft packs; one line each in `ags-design`, `ags-build`, `ags-test-plan`, `ags-review`; `ags-verify` records line counts. |
| 8 | The reviewer agent preloaded only `ags-review` and `ags-erp-knowledge`. | **Done**: `ags-code-craft` added (cross-cutting); other packs read on demand. Preloading injects `SKILL.md` only, so each pack's checklist is inside it. |
| 9 | No skill has a trigger-evaluation set. | **Not done, by design**: stage skills are invoked by name by the conductor; the 20-query trigger loop applies to model-invoked skills only. `ags-erp-knowledge` and `ags-ui-craft` are the two that could be loaded by description; revisit if the reviews show missed loads. |
| 10 | No evaluation (three scenarios with and without the skill) exists for the existing 12. | **Open**: recorded for the first real changes of the test-suite phase, where `.delivery/skill-feedback.md` will show misses. The new skills got behaviour tests in the 1.2.0 review (see the review files). |

## Not verified
Whether the Claude Code skill listing in this installation truncates any of these descriptions (check `/doctor` or `/skill-doctor`). Whether the new references are read when needed: the first real change will show it.
