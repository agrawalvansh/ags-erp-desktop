---
name: ags-erp-knowledge
description: Reference pack about the AGS ERP app for every harness stage - the invariants that must never break (money, ledger identity, invoice status, linked entries, migrations, IPC), the exact commands to build and test, the code map and protected paths, and known gotchas. Read it at the start of every stage and before reviewing.
---

# AGS ERP knowledge (read first, every stage)

The source of truth for the rules is `.claude/CLAUDE.md` ("Important invariants") and `docs/migrations.md`; these references are a working summary for the harness. If they disagree with the code or CLAUDE.md, the code and CLAUDE.md win - and you log the gap in `.delivery/skill-feedback.md`.

Read in this order:
1. `references/invariants.md` - the rules a change must not break.
2. `references/commands.md` - exact commands (build, tests, window suites, rehearsal) and when to run which.
3. `references/code-map.md` - where things live, which paths are protected, and the shared-code opportunities already measured.
4. `references/gotchas.md` - known traps (flaky window suites, line endings, native module ABI, data facts).

Standing owner decisions that apply to every change: no git tags; look changes shown and approved before they are built; the Jama | Maal side-by-side ledger layout is frozen; out of scope this cycle: Bill Scanner, Voice input, GST, Stock; whole-rupee amounts everywhere with an error (never silent rounding) for decimals; live board is `docs/TRACKER.md`.
