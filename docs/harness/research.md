# Research behind the harness

What the design is based on, what was actually read, and how far to trust each source. Written 2026-12-28. Third-party pages are signals, not proof; Anthropic's own documentation is the nearest to authoritative.

## Sources and confidence
| Source | What was read | Confidence |
|---|---|---|
| Anthropic: [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents) | full page | **High** (official) |
| Anthropic: [How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system) | full page | **High** |
| Anthropic: [Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) | full page | **High** |
| Claude Code docs: [sub-agents](https://code.claude.com/docs/en/sub-agents), [hooks](https://code.claude.com/docs/en/hooks), [skills](https://code.claude.com/docs/en/skills), [best practices](https://code.claude.com/docs/en/best-practices) | most of each (long pages partly summarised) | **High** |
| Cognition: [Don't build multi-agents](https://cognition.com/blog/dont-build-multi-agents) | full page | Medium: a principle with one illustrative example, no benchmark |
| [Superpowers](https://github.com/obra/superpowers) (MIT) | README + 8 skill files, rules read verbatim | Medium-high |
| [BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD), [Spec Kit](https://github.com/github/spec-kit), [OpenSpec](https://github.com/Fission-AI/OpenSpec) (all MIT) | READMEs and a few doc pages | Medium (self-described) |
| MAST: [Why do multi-agent LLM systems fail?](https://arxiv.org/html/2503.13657) | via search summary | Medium (academic, one benchmark) |
| Subagent cost blogs, e.g. [what a Claude Code subagent costs](https://dev.to/rulestack/what-a-claude-code-subagent-actually-costs-measuring-the-436k-token-fixed-overhead-46g6) | via search summary | **Low-medium**: individual measurements, figures differ between posts |
| Self-review bias, e.g. [adversarial code review](https://www.augmentcode.com/guides/adversarial-code-review), [cross-model review (arXiv 2610.01471)](https://arxiv.org/pdf/2610.01471) | via search summary | **Low**: mostly secondhand, no direct same-context vs fresh-context result seen |
| Legacy-code / AI-refactoring blogs | via search summaries | **Low** (vendor / practitioner opinion) |
| [Impeccable](https://github.com/pbakaus/impeccable) (Apache-2.0) and your UI/UX links | README, site, slop catalogue | Medium (self-described); used for the UI craft rules, not installed yet |
| Your own `sn-agentic-delivery` plugin and ServiceNow harness (local) | changelog, skills, hooks, plan | **High for this kind of pipeline** (your own experience: 7 role agents were cut to skills-first because subagents re-read context and multiplied cost) |

## What the evidence says and how v1 uses it
- **Multi-agent systems break at hand-offs and verification** (MAST: about 44% design failures, 32% misalignment, 23.5% verification failures; systems with explicit verifiers failed less). -> Hand-offs only through files; ONE agent carries the work so there is no role-to-role hand-off; an independent reviewer is the explicit verifier.
- **Keep one context for tightly coupled work** (Cognition; Claude Code docs: parallel writers need separate worktrees). -> Roles are hats of one agent. A parallel developer is allowed only for truly independent slices in a separate worktree.
- **Independence matters for review** (Claude Code docs: "a reviewer that hasn't seen how the code was written"; self-preference studies, weaker evidence). -> The reviewer is a separate fresh-context agent on a different model, twice per change.
- **Cost** (Anthropic: about 4x for an agent and 15x for multi-agent versus chat; blogs: fixed per-spawn overhead, skill about 1.4x vs subagent review about 2.1x). -> One separate agent only; effort scaling (trivial / standard / risky); the cost per change is recorded to check this.
- **Characterization tests first, by someone other than the code's author, baseline tests read-only, small slices** (legacy-code sources, low confidence but consistent; Feathers' classic rule). -> Tester hat writes and locks them; a hook protects them; slices capped at about 20 files / 500 lines.
- **Superpowers' iron laws:** no production code without a failing test; no completion claim without fresh evidence; stop only for destructive or outside-the-branch actions. -> `ags-build`, `ags-verify`, rules.
- **OpenSpec / Spec Kit / BMAD:** one folder per change with delta specs and acceptance scenarios; a constitution and a check of code against spec; analyst / architect / developer / test-architect roles; "the developer stops at built, a human accepts". -> change folders, `spec.md`, rules, the hats, gates G1-G4.
- **Anthropic guidance:** start with the simplest workflow; scale effort to task size; a delegation brief needs objective, output format, tools and boundaries; use hooks, not prose, for rules that must always hold; the `if` filter of hooks is best-effort. -> `ags-deliver` reviewer brief, effort levels, the four hooks.
- **Skipped on purpose:** BMAD's full product-management stack (greenfield and costly), many personas, marketing design skills, the Stop hook (loop risk).

## Where the evidence is weak (stated plainly)
No controlled benchmark compares one agent plus skills against several agents on work like this; the cost numbers are blog measurements; and the benefit of a fresh-context reviewer rests mostly on the Claude Code docs and secondhand studies. The harness therefore records reviewer runs, fix cycles and context resets for every change; `ags-improve` revises the design if the numbers say so.

## What the two independent reviews added (2026-12-28)
Both reviewers did their own web research (Superpowers, Spec Kit, OpenSpec, BMAD, Anthropic's best-practices and long-running-agent posts, MAST, a METR study) and agreed the design is sound. What they found that the first research missed: the PowerShell tool is a separate, unguarded tool on Windows; non-zero exits go to a different hook event; "rules that can't have exceptions belong in hooks plus deny rules"; OpenSpec's archive of change deltas into a living spec and BMAD's fast lane / release gate are things this harness lacked (fast lane and release added in 1.1; the living-spec archive is deferred to 1.2); a METR randomised trial suggests process overhead is a real cost, which is why effort scaling and the owner-turn count are now explicit. See [reviews/triage-1.md](reviews/triage-1.md).

## Safety notes from the research
One fetched gist contained an instruction aimed at AI agents and a dev.to skill pushes `curl | bash`: nothing was installed from them, and web text is treated as data everywhere in the harness.
