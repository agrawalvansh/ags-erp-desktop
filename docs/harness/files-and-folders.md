# Files and folders

```
.claude/
  CLAUDE.md                 project rules for the AI (invariants, commands) - includes a pointer to this guide
  HARNESS.md                harness version and map
  settings.json             wires the hooks, plus permission rules (deny tags/force-push/PROD file, ask on push)
  agents/ags-reviewer.md    the one separate agent
  skills/                   ags-deliver, ags-analyze, ags-design, ags-ui-craft, ags-test-plan, ags-build, ags-verify,
                            ags-review, ags-close, ags-improve (owner-only), ags-release (owner-only), ags-erp-knowledge (+ references/)
                            (add-ipc-handler and web-design-guidelines are older project skills, still used)
  hooks/                    guard-protected-files.js, guard-bash.js, check-test-output.js, session-context.js
    lib/                    shared helpers (common.js) and the frozen-migration tool (freeze.js)
    frozen.json             fingerprints of the shipped migrations (v1-v7, safeAddColumn, helper file) + the release commit
    tests/hooks.test.js     hook and wiring tests (npm run test:harness)
  design/                   (created by the first UI slice) PRODUCT.md, DESIGN.md, page overrides, references
.delivery/
  README.md                 what this folder is
  ACTIVE                    the id of the one active change (one line; emptied when it closes)
  MAINTENANCE               (git-ignored, local) today's date = you allowed harness maintenance today
  templates/                blank versions of every change file
  changes/CHG-nnn/          one folder per change (below)
  skill-feedback.md         gaps found in the harness while working
  learnings.md              lessons about the app and the process
  flakes.md                 flaky test log
docs/
  TRACKER.md                the live board (items, approvals, decisions, release board, build gate, inbox)
  harness/                  this guide
  audit/                    baseline results, test matrix, duplication reports
scripts/check-harness.js    structure/docs/secrets/frozen/change-folder check (npm run harness:check)
```

## Inside a change folder `.delivery/changes/CHG-nnn/`
| File | Written by | Meaning |
|---|---|---|
| `status.md` | conductor | front matter: `kind`, `effort`, `stage`, `waiting_for`, `next_action`, `updated`; a log; metrics at close |
| `request.md` | conductor | your words verbatim + your G0 inputs |
| `spec.md`, `uat.md` | analyst | delta spec with `CHG-nnn/AC-nnn` criteria; your plain-language test script |
| `design.md`, `demo/` | architect | design, slices, demo (HTML + notes + screenshots) |
| `test-plan.md`, `locked-tests.txt` | tester | decisions per criterion (preserve vs expected-to-change); the preserve tests locked from design review on |
| `slice-n-report.md` | developer | what was built, real command results, compliance checklist |
| `review-design.md`, `review-final.md`, `review-verify.md`, `ac-trace.md` | reviewer | independent findings and the criterion-to-test trace |
| `verify-report.md` | conductor | fresh command results |
| `qa-results.md` | tester | every criterion with evidence; break-a-rule-once |
| `feedback.md` | conductor | your feedback rounds at G3 |
| `decisions.md` | everyone | append-only decision log, including the gate approvals the hooks look for |
| `defects.md` | conductor | findings with root cause, status, cycles |
| `handoff.md` | conductor | what changed, rollback, pending owner checks |
Trivial and small changes keep only `request.md`, `status.md` (with its log), `decisions.md`, `verify-report.md`, `handoff.md` (+ `review-final.md` for small).

## Ids that connect everything
Tracker row (carries the change id) -> `CHG-nnn` -> criteria `CHG-nnn/AC-nnn` -> tests titled with the criterion id -> test matrix rows -> commit messages (both ids) -> To-Do / audit ids in the spec.

## What is committed
Everything above is tracked in git (so the process is visible and reviewable on GitHub) except personal/local files: `.claude/.me/`, `.claude/settings.local.json`, `.delivery/MAINTENANCE`, `docs/erp-PROD.db` (real data copy), `skills-lock.json`.
