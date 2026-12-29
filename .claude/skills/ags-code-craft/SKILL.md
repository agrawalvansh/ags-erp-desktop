---
name: ags-code-craft
description: Rules for writing minimal, correct, senior-level code in AGS ERP and for shrinking repeated code without changing behaviour - reuse search before writing, delete first, extract only what is identical, one parameter per real difference, one kind of change per commit, measure and report lines before and after. Use in design and build for every change, in the reviewer's code-quality pass, and for any refactor, clean-up or "make this smaller" request.
---

# Code craft: minimal, correct, boring

The app works in production and a lot of it is copied (customer and supplier twins, one very large `Invoice.jsx`, the add-item form copied four times; the measured list is in `references/duplication-in-this-app.md`). The aim is **the same behaviour with far less code**, and new code that never adds to the copying. "Minimal" means the fewest *concepts* a reader must hold, not the fewest characters: a clever one-liner is not minimal.

## Rules that must survive (read first)
1. **Behaviour is the spec.** Tests pass before and after, and a shrink changes no test expectation. Why: without a pinned behaviour a "simplification" is a rewrite nobody can verify.
2. **Search before you write.** Grep for an existing component, helper or handler and write the query and what you found in the slice report. Why: agents tend to write near-copies instead of extending what exists (practitioner reports, medium confidence).
3. **Delete first.** Remove dead code, unused props, wrappers and branches before adding anything, and only with evidence that they are unreachable. Why: the cheapest line is the one that is gone.
4. **Beck's order:** it passes the tests, it reveals intent, it has no duplication, it has the fewest elements. A lower rule never overrides a higher one.
5. **Extract only what is identical.** Move the identical core verbatim into one place; fold each real difference in as ONE explicit parameter or data entry whose default reproduces the old behaviour. A difference that is a **code path** (a ledger write, a different validation) is not data: keep it in a thin per-party wrapper and say so in the design. Why: an abstraction whose callers differ is the costly kind.
6. **Wrong abstraction? Undo it.** If a shared piece collects flags and `if (isSupplier)` branches, inline it back into the callers, delete what each does not use, and re-extract. Duplication is cheaper than the wrong abstraction.
7. **Two cases are enough; no framework for a third.** Do not build for a hypothetical third screen (YAGNI). The rule of three applies to new, unrelated look-alikes; an existing customer/supplier pair that is measurably near-identical is already proven to be one thing and may be merged at two.
8. **One kind of change per slice (and per commit where commits are allowed):** behaviour, restructuring, rename and look changes are never mixed. Why: a reviewer can then check each kind with the right tool, and a rename hides real edits. Commits follow the owner's permission recorded in `decisions.md` (for a refactor the G1 question includes local commits per slice, never a push).
9. **Measure and report with countable proxies** (the slice report has the rows): non-blank lines before and after; files and exports added and removed; mode or party flags added to shared code; `if (isSupplier ...)`-style branches inside shared code (target 0, each needs a reason). Readability is a judgement the reviewer states with one example, never a score. A smaller number bought with unreadable code is a fail.
10. **Coverage gate for a shrink:** do not shrink an area until the tests that pin it exist and its coverage is recorded in the change. Where coverage cannot be measured yet, record the list of pinned behaviours and say "not measured". **A React page cannot be pinned today** (no component test harness): its shrink is blocked until one exists (`ags-test-craft`, coverage reference). Handler shrinks are possible now.

## The shrink, in order (full version: `references/shrink-protocol.md`)
1. Measure: lines, identical versus different lines between the copies, the owner's target. 2. Pin behaviour with characterization tests (including error paths and every difference); run them on the untouched code. 3. Prove they have teeth: break the duplicated block in a few distinct ways (for money or ledger code, a mutation pass), see tests fail each time, revert. 4. Extract the identical core verbatim; both callers use it; tests green; commit. 5. Fold in each difference one at a time, default = old behaviour; tests green; commit each. 6. Delete dead code last. 7. Stop when the remaining differences are real business rules, the target is met, or the next step needs new flags. 8. Report before/after, what was extracted, what was left and why.

## Size and shape (judgement, from this repo's measurements)
A file over ~600 lines needs a split note in the design (why it stays, or how it splits). Lists, forms and dialogs that already exist in `src/components/` or `src/utils/` are reused, never copied; customer and supplier variants are built once with the real difference as configuration. Current numbers come from the size script (`node .claude/skills/ags-code-craft/scripts/size-report.js`), the measured hot spots from `references/duplication-in-this-app.md`.

## Checklist for the reviewer (pass or fail with evidence)
- [ ] Slice report shows the reuse search (query and result)
- [ ] No new copy of an existing component, handler or helper; no `Supplier`/`Customer` twin file
- [ ] Shared code has no mode flags beyond the listed real differences; defaults reproduce old behaviour
- [ ] Tests unchanged in intent for a behaviour-preserving change; coverage or pinned-behaviour list recorded
- [ ] One kind of change per slice; no incidental renames
- [ ] The four proxies are reported and re-derived by the reviewer (`git diff --shortstat` plus `wc -l`; the conductor runs the size script and pastes its output into `verify-report.md`); a readability remark with one example
- [ ] No speculative parameters, options or layers for cases that do not exist

## References
- `scripts/size-report.js` - run it (read-only) for current non-blank line counts, files over budget, customer/supplier twins and, with `--vs <ref>`, the change since a commit.
- `references/shrink-protocol.md` - read when a change merges, splits or de-duplicates code.
- `references/duplication-in-this-app.md` - read when choosing where to start, or when sizing a clean-up.

Sources and how far each was verified: `docs/harness/research.md`. The 600-line budget and the countable proxies are this project's judgement.
