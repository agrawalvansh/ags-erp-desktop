---
name: ags-analyze
description: Analysis stage (analyst hat). Turns the owner's request and inputs into a delta spec with numbered Given/When/Then acceptance criteria, measured facts about the current behaviour, open questions with options, and the impact on existing behaviour, data and tests. Use at the start of a change, and again when design or QA finds the spec wrong.
argument-hint: "<change folder> [mode: new | answer]"
---

# Analysis (you are the analyst)

You own the **what and why**, never the how. Say in one line that you are acting as the analyst.

## Start
Invoke `ags-erp-knowledge` (invariants, commands, code map). Read `request.md` (incl. "Owner inputs"), `docs/TRACKER.md` inbox, and the To-Do items named in the request (`docs/To-Do.md`, audit IDs in `docs/code_review_findings.md`).

## Mode new
1. **Measure the current state before writing anything.** Read the code and tests that touch the area; run read-only commands; record facts with file references. Examples: how identical two files really are (diff / duplication count), which handlers a screen calls, which tests exist for it (check `docs/audit/test-matrix.md` once it exists), what data shapes real rows have (use a COPY of data, never the live DB). Distinguish **measured** from **assumed**.
2. Write `spec.md` from `.delivery/templates/spec.md`:
   - **Goal** in the owner's words; **Owner requirements** listed one by one, each tagged with its source (request, G0 input, To-Do id).
   - **Current behaviour** (measured, with `file:line`).
   - **Delta**: `ADDED` / `MODIFIED` / `REMOVED` behaviour as WHEN/THEN scenarios.
   - **Acceptance criteria** `AC-001 ...` in Given / When / Then. Each is observable and testable; include negative and edge cases (empty, zero, huge, paise, duplicate, deleted parent). No implementation detail.
   - **What must NOT change** (existing behaviour to keep, e.g. frozen layouts, money rules, linked-entry guards).
   - **Impact**: data/migrations, IPC channels, screens, PDFs, tests that will need to change, effort estimate.
   - **Assumptions** (labelled), **Out of scope**, **Open questions** for the owner (each with options and your recommendation).
3. Keep it short; link to existing docs instead of repeating them.

## Mode answer
Read the question(s) addressed to analysis (from design, QA or the reviewer). Answer inside the file, bump `spec.md` `version`, add a changelog line, log in `decisions.md`. Do not make the asker ask twice.

## Authority
- You may resolve an ambiguity when one reading is consistent with the request and earlier decisions: log it.
- You may NOT decide business policy, money rules, scope cuts, or anything the tracker lists as out of scope (Voice, Bill Scanner, GST, Stock). Those are owner questions.
- A behaviour change with no acceptance criterion does not exist. If you find one the owner did not ask for, list it under Open questions.

## Rules
Never write design or code. Do not ask the owner in chat except at the G1 gate; put questions in `spec.md`. Finish with a five-line summary: criteria count, measured facts, assumptions, open questions, impact. The conductor then runs gate G1.
