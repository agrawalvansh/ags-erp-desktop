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

## Research for the skill-writing guide and the craft packs (2026-12-29)
Read by fetch agents with narrow briefs; "full" = page text read, "summary" = the fetch tool returned a model summary of a long page (treat as medium), "search" = snippets only. Anything a page did not say is marked "not stated" in the pack that uses it, or "(judgement)".

| Topic | Source | Level | Confidence |
|---|---|---|---|
| Skills | Anthropic [Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices), Claude Code [skills docs](https://code.claude.com/docs/en/skills), installed `skill-creator` and `plugin-dev:skill-development` | full | **High** (official / installed) |
| Skills | Claude Code [best practices](https://code.claude.com/docs/en/best-practices), [sub-agents](https://code.claude.com/docs/en/sub-agents) (`skills:` preload) | full / summary | High / Medium |
| Minimal code | Sandi Metz [The Wrong Abstraction](https://sandimetz.com/blog/2016/1/20/the-wrong-abstraction), Fowler [Beck Design Rules](https://martinfowler.com/bliki/BeckDesignRules.html), [Yagni](https://martinfowler.com/bliki/Yagni.html), [Function Length](https://martinfowler.com/bliki/FunctionLength.html), [refactoring catalog](https://refactoring.com/catalog/) | full | High (well-known practitioners; opinions, not measurements) |
| Minimal code | [Agentic Refactoring: an empirical study of AI coding agents](https://arxiv.org/html/2511.04824) | abstract + intro full, results summary | Medium (one study) |
| Minimal code | "AI code duplication up / refactoring down" figures (GitClear, cited secondhand in search results) | search | **Low**: not used as a number anywhere |
| UI | NN/g [Data Tables](https://www.nngroup.com/articles/data-tables/), W3C APG [grid](https://www.w3.org/WAI/ARIA/apg/patterns/grid/) and [modal dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) | full | High |
| UI | React docs [You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect), [Choosing the State Structure](https://react.dev/learn/choosing-the-state-structure) | full | High (official) |
| UI | [TanStack Table v8 intro](https://tanstack.com/table/v8/docs/introduction) + README | full | Medium: version, React 19 support and bundle size **not stated**; read and pin the version before any use |
| UI | GOV.UK [text input](https://design-system.service.gov.uk/components/text-input/), NN/g [web form design](https://www.nngroup.com/articles/web-form-design/), MDN [Intl.NumberFormat](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat) | full | High (INR whole-rupee options **not stated**; crore grouping is an inference) |
| UI | SAP Fiori keyboard support | fetch refused (403) | not used |
| Backend | Electron [security](https://www.electronjs.org/docs/latest/tutorial/security), [IPC](https://www.electronjs.org/docs/latest/tutorial/ipc), [context isolation](https://www.electronjs.org/docs/latest/tutorial/context-isolation) | paraphrased full | High (official) |
| Backend | SQLite [WAL](https://www.sqlite.org/wal.html), [STRICT tables](https://www.sqlite.org/stricttables.html), [foreign keys](https://www.sqlite.org/foreignkeys.html), [pragma](https://www.sqlite.org/pragma.html), [ALTER TABLE](https://www.sqlite.org/lang_altertable.html) (12-step rebuild) | full / summary | High (official); pragma page partly summary |
| Backend | better-sqlite3 [performance](https://github.com/WiseLibs/better-sqlite3/blob/master/docs/performance.md), [API](https://github.com/WiseLibs/better-sqlite3/blob/master/docs/api.md), [compilation](https://github.com/WiseLibs/better-sqlite3/blob/master/docs/compilation.md) | full | High; the bundled SQLite version on `master` (3.54.1) may differ from the installed package: check with `SELECT sqlite_version()` |
| Integration | Electron [webContents print/printToPDF](https://www.electronjs.org/docs/latest/api/web-contents) (summary), [Notification](https://www.electronjs.org/docs/latest/api/notification) (full) | mixed | High / Medium; Windows toast prerequisites **not stated** |
| Ledger | Modern Treasury [immutability](https://www.moderntreasury.com/journal/enforcing-immutability-in-your-double-entry-ledger), Square [Books](https://developer.squareup.com/blog/books-an-immutable-double-entry-accounting-database-service/) | full | Medium (vendor blogs; enforcement layers and reconciliation jobs **not stated** by either; the trigger layer is this project's own design) |
| Testing | Fowler [practical test pyramid](https://martinfowler.com/articles/practical-test-pyramid.html) (truncated), [TestPyramid](https://martinfowler.com/bliki/TestPyramid.html), [TestCoverage](https://martinfowler.com/bliki/TestCoverage.html), Kent C. Dodds [testing trophy](https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications), [write tests](https://kentcdodds.com/blog/write-tests) | full / partly summary | High (opinion pieces by recognised authors) |
| Testing | Feathers [characterization testing](https://michaelfeathers.silvrback.com/characterization-testing), [Stryker](https://stryker-mutator.io/docs/stryker-js/introduction/) docs | full | High / Medium: Stryker **does not mention `node:test`**; it would need the generic command runner (no coverage-based speed-up) - verify in a scratch folder before promising it |

What these pages **do not** support (so the packs say "(judgement)" or "not verified"): a numeric LOC reduction target, a data-entry validation-timing rule, a trigger-based immutability recipe from the ledger vendors, the effect of a headless table library on total code size, and mutation-testing cost for this repository.

Fowler's coverage page is the basis for the plan's stance: coverage shows what is untested, not how good the tests are; a target can be gamed; expect the upper 80s-90s with thoughtful testing and be suspicious of 100%.
