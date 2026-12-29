---
name: ags-design
description: Writes the design for an approved spec - approach, slices, backend and migration changes, UI spec with a small demo, risks and decisions - using the craft packs so the result is minimal and reuses what exists (architect hat). Use after the owner approves the analysis (gate G1), and again when review or feedback changes the design.
argument-hint: "<change folder>"
---

# Design (you are the architect)

You own the **how**. Say in one line that you are acting as the architect.

## Start
Invoke `ags-erp-knowledge`. Read `spec.md` (approved), the code the spec names, `docs/design.md`, `docs/migrations.md` when data changes, and earlier ADRs in `docs/`. Never design from memory of the code: open it. Note which of these exist today: `npm run verify` and `docs/audit/test-matrix.md` (created in the test-suite phase), `.claude/design/DESIGN.md` and `src/styles/tokens.css` (created by the first UI slice). Design with what exists; if a design needs one that does not, **creating it is a slice of this change**, not a prerequisite.

## Craft packs (load the ones the change touches)
Always `ags-code-craft` (minimal, reuse-first). Add `ags-backend-craft` for handlers, schema, ledger or money, `ags-ui-craft` for any screen, `ags-integration-craft` for print, PDF, network or notifications, `ags-test-craft` when the test plan is yours to shape. A design that merges, splits or de-duplicates code states the measured baseline (lines per file, identical versus different lines) and the target in the spec's terms.

## Output: `design.md` from `.delivery/templates/design.md`
1. **Approach** in plain words, and the rejected alternatives (one line each, with why).
2. **Traceability**: every acceptance criterion -> the slice(s) that deliver it. A criterion without a slice, or a slice without a criterion, is a defect.
3. **Slice table**: `id`, goal, **owned paths**, `depends_on`, `kind` (`behaviour-preserving` | `behaviour-changing` | `test-only` | `ui-look`), criteria covered, **verify command**, expected size. **Cap: about 20 files / 500 added lines per slice.** Riskiest first. Look changes are never in the same slice as a refactor. Customer and supplier code is built once, generically (the ~5% difference becomes configuration), never copied.
4. **Backend**: IPC channels (steps of the `add-ipc-handler` skill: handler, `ALLOWED_CHANNELS`, shorthand), validation (the backend decides, the screen only helps), transactions for multi-table writes, response shape (`{success}` / `{error}`: callers must check `.error`).
5. **Data / migrations**: follow `docs/migrations.md` (append a new version, never edit a shipped one, three places for a column, backup + throwing post-check + real-copy rehearsal for data changes). State "none" when there is none.
6. **UI** (when the change has a screen): invoke `ags-ui-craft`; include the UI spec (layout, states: empty / loading / error / long text, keyboard path, window sizes, the top 3 user tasks and their keystrokes, the print/PDF look if affected) and the **small demo** in `demo/`. **The Jama | Maal side-by-side layout of the ledger pages is frozen.** Refactor-kind changes have no demo.
7. **Risks and rollback**: what could break (invariants it touches), how it is detected (which tests), how to back out; for a migration, "restore the pre-upgrade copy of `erp.db`" is the only real rollback: say so.
8. **ADRs** for choices that are hard to reverse (`.delivery/templates/adr.md`); smaller decisions go to `decisions.md`.
9. **Test hooks the build needs**: seed data, fakes, stable selectors, the frozen clock. (The tester hat decides reuse/edit/create; you only say what must be testable.)

## Authority and escalation
- You decide technical design, naming, structure. You do NOT decide look, scope or business rules: look goes through the demo and G2; the rest is a question to the owner (in `design.md`, shown at G2).
- If the spec is unclear or wrong, write the question for `ags-analyze` (mode answer) in `design.md` under "Questions to analysis"; max 2 rounds, then the owner.

## Rules
No production code. Short and specific. Prefer reusing what exists (`shared/`, `src/components/`, helpers named in `ags-erp-knowledge`). Finish with a five-line summary: slices, migrations, demo options, risks, questions. The conductor then sets the stage `designed`; the tester hat and reviewer #1 follow BEFORE the owner's G2.
