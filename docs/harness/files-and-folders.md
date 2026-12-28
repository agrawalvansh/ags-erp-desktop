# Files and folders

```
.claude/
  CLAUDE.md                 project rules for the AI (invariants, commands) - includes a pointer to this guide
  HARNESS.md                harness version and map
  settings.json             wires the hooks
  agents/ags-reviewer.md    the one separate agent
  skills/                   ags-deliver, ags-analyze, ags-design, ags-ui-craft, ags-test-plan, ags-build,
                            ags-verify, ags-review, ags-close, ags-improve, ags-erp-knowledge (+ references/)
                            (add-ipc-handler and web-design-guidelines are older project skills, still used)
  hooks/                    guard-protected-files.js, guard-bash.js, check-test-output.js, session-context.js
    lib/                    shared helpers (common.js) and the frozen-migration tool (freeze.js)
    frozen.json             fingerprints of the shipped migrations (v1-v7)
    tests/hooks.test.js     hook tests (npm run test:harness)
  design/                   (created in the UI work) PRODUCT.md, DESIGN.md, page overrides, references
.delivery/
  README.md                 what this folder is
  templates/                blank versions of every change file
  changes/CHG-nnn/          one folder per change (below)
  skill-feedback.md         gaps found in the harness while working
  learnings.md              lessons about the app and the process
docs/
  TRACKER.md                the live board (items, approvals, decisions, release board, build gate, inbox)
  harness/                  this guide
  audit/                    baseline results, test matrix, duplication reports
scripts/check-harness.js    structure/docs/secrets/frozen check (npm run harness:check)
```

## Inside a change folder `.delivery/changes/CHG-nnn/`
| File | Written by | Meaning |
|---|---|---|
| `status.md` | conductor | front matter: `stage`, `waiting_for`, `next_action`, `effort`; metrics at close |
| `request.md` | conductor | your words verbatim + your G0 inputs |
| `spec.md` | analyst | delta spec, acceptance criteria, open questions |
| `design.md`, `demo/` | architect | design, slices, demo (HTML + notes + screenshots) |
| `test-plan.md`, `locked-tests.txt` | tester | decisions per criterion; baseline tests locked from design review on |
| `slice-n-report.md` | developer | what was built, real command results, compliance checklist |
| `review-design.md`, `review-final.md`, `review-verify.md`, `ac-trace.md` | reviewer | independent findings and the criterion-to-test trace |
| `verify-report.md` | conductor | fresh command results |
| `qa-results.md` | tester | every criterion with evidence; break-a-rule-once |
| `feedback.md` | conductor | your feedback rounds at G3 |
| `decisions.md` | everyone | append-only decision log (also gates and approvals) |
| `defects.md` | conductor | findings with root cause, status, cycles |
| `handoff.md` | conductor | what changed, rollback, pending owner checks |

## What is committed
Everything above is tracked in git (so the process is visible and reviewable on GitHub) except personal/local files: `.claude/.me/`, `.claude/settings.local.json`, `docs/erp-PROD.db` (real data copy), `skills-lock.json`.
