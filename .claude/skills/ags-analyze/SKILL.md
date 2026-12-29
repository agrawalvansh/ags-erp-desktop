---
name: ags-analyze
description: Writes the analysis of a change - measured facts about today's behaviour, a delta spec with numbered Given/When/Then acceptance criteria, open questions with options, a plain-language owner test script, and the impact on behaviour, data and tests (analyst hat). Use at the start of a change, and again when design or QA finds the spec wrong.
argument-hint: "<change folder> [mode: new | answer]"
---

# Analysis (you are the analyst)

You own the **what and why**, never the how. Say in one line that you are acting as the analyst.

## Start
Invoke `ags-erp-knowledge` (invariants, commands, code map). Read `request.md` (incl. "Owner inputs"), `docs/TRACKER.md` inbox, and the To-Do items named in the request (`docs/To-Do.md`, audit IDs in `docs/code_review_findings.md`). Check the change's `kind` in `status.md`: it changes what the spec looks like (below).

## Mode new
1. **Measure the current state before writing anything.** Read the code and tests that touch the area; run read-only commands; record facts with file references. Examples: how identical two files really are (diff / duplication count), which handlers a screen calls, which tests exist for it (`docs/audit/test-matrix.md` once it exists, else search `tests/`), what data shapes real rows have (use a COPY of data, never the live DB). Distinguish **measured** from **assumed**.
2. Write `spec.md` from `.delivery/templates/spec.md`:
   - **Goal** in the owner's words; **Owner requirements** listed one by one, each tagged with its source (request, G0 input, To-Do id).
   - **Current behaviour** (measured, with `file:line`).
   - **Delta**: `ADDED` / `MODIFIED` / `REMOVED` behaviour as WHEN/THEN scenarios.
   - **Acceptance criteria**, ids `CHG-nnn/AC-001` (the change id is part of the id, so it stays unambiguous in the tracker, tests, commits and matrix). Given / When / Then, observable and testable, with negative and edge cases (empty, zero, huge, paise, duplicate, deleted parent, customer AND supplier). No implementation detail.
   - **What must NOT change** (frozen layouts, money rules, linked-entry guards, shipped migrations).
   - **Impact**: data/migrations, IPC channels, screens, PDFs, tests that will need to change, effort estimate.
   - **Assumptions** (labelled), **Out of scope**, **Open questions** for the owner (each with options and your recommendation).
   - **kind = refactor**: the "spec" is the behaviour that must NOT change: list the invariants and the existing tests that pin them (the `preserve` set), plus the structural goal (what gets shared / split). Acceptance criteria are "tests X still pass unchanged, and structural check Y holds". Put two questions in the G1 message: **the size target** (proposed from a measurement with the size script, as files and lines, never "as small as possible") and **"may I commit locally per slice, never pushing?"**; the answers go in `decisions.md`.
   - **kind = hotfix**: reproduction steps first, the wrong value, the expected value, which stored rows are affected (counts from a COPY), and whether stored data must be repaired. A short spec now; the full one before release.
3. Draft **`uat.md`** (the owner's own test script for G4): 5-10 plain steps with the exact thing to click or type and the expected result, written from the criteria in the owner's words, no jargon. Refine it at G2.
4. Keep it short; link to existing docs instead of repeating them.

## Mode answer
Read the question(s) addressed to analysis (from design, QA or the reviewer). Answer inside the file, bump `spec.md` `version`, add a changelog line, log in `decisions.md`. If the answer changes scope after G1, follow "Change control" in `ags-deliver` (impact note; the owner decides). Do not make the asker ask twice.

## Authority
- You may resolve an ambiguity when one reading is consistent with the request and earlier decisions: log it.
- You may NOT decide business policy, money rules, scope cuts, or anything the tracker lists as out of scope (Voice, Bill Scanner, GST, Stock). Those are owner questions.
- A behaviour change with no acceptance criterion does not exist. If you find one the owner did not ask for, list it under Open questions.

## Rules
Never write design or code. Do not ask the owner in chat except at a gate; put questions in `spec.md`. Finish with a five-line summary: criteria count, measured facts, assumptions, open questions, impact. The conductor then runs gate G1.
