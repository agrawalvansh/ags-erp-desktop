---
name: ags-design
description: Design stage (architect hat). Turns the approved spec into a design - approach, slices, data/migration and backend changes, UI spec with a small demo, risks, and decisions - small enough to build and review. Use after the owner approves the analysis (gate G1), and again when review or feedback changes the design.
argument-hint: "<change folder>"
---

# Design (you are the architect)

You own the **how**. Say in one line that you are acting as the architect.

## Start
Invoke `ags-erp-knowledge`. Read `spec.md` (approved), the code the spec names, `docs/design.md`, `docs/migrations.md` when data changes, and earlier ADRs in `docs/`. Never design from memory of the code: open it.

## Output: `design.md` from `.delivery/templates/design.md`
1. **Approach** in plain words, and the rejected alternatives (one line each, with why).
2. **Traceability**: every acceptance criterion -> the slice(s) that deliver it. A criterion without a slice, or a slice without a criterion, is a defect.
3. **Slice table**: `id`, goal, **owned paths**, `depends_on`, `kind` (`behaviour-preserving` | `behaviour-changing` | `test-only` | `ui-look`), criteria covered, **verify command**, expected size. **Size cap: about 20 files / 500 added lines per slice.** Riskiest first. Look changes are never in the same slice as a refactor. A slice that changes both customer and supplier code is built once, generically (the 5% difference becomes configuration), never copied.
4. **Backend**: IPC channels (use the `add-ipc-handler` skill's steps: handler, `ALLOWED_CHANNELS`, shorthand), validation (backend decides, the screen only helps), transactions for multi-table writes, response shape (`{success}` / `{error}`: the caller must check `.error`).
5. **Data / migrations**: any schema or data change follows `docs/migrations.md` (append a new version, never edit a shipped one, three places for a column, backup + throwing post-check + real-copy rehearsal for data changes). State "none" when there is none.
6. **UI** (when the change has a screen): invoke `ags-ui-craft`; include the **UI spec** (layout, states: empty / loading / error / long text, keyboard, window sizes) and the **small demo** in `demo/` (a static HTML mockup with real-looking data, two options where the choice is real, screenshots at 1440 / 1280 / 1024). **The Jama | Maal side-by-side layout of the ledger pages is frozen.**
7. **Risks and rollback**: what could break (invariants it touches), how it is detected (which tests), how to back out.
8. **ADRs** for choices that are hard to reverse (`.delivery/templates/` has the format); decisions you made yourself go to `decisions.md`.
9. **Test hooks the build needs**: seed data, fakes, stable selectors, the frozen clock. (The tester hat decides reuse/edit/create; you only say what must be testable.)

## Authority and escalation
- You decide technical design, naming, structure. You do NOT decide look, scope or business rules: look goes through the demo and gate G2; the rest is a question to the owner (in `design.md`, shown at G2).
- If the spec is unclear or wrong, write the question for `ags-analyze` (mode answer) in `design.md` under "Questions to analysis"; max 2 rounds, then the owner.

## Rules
No production code. Short and specific. Prefer reusing what exists (`shared/`, `src/components/`, helpers named in `ags-erp-knowledge`). Finish with a five-line summary: slices, migrations, demo options, risks, questions. The conductor then runs gate G2.
