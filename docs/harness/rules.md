# Rules (the harness "constitution")

These apply to every stage. Rules marked **[hook]** are enforced by a script, not only by this page. The app's own invariants (money, ledger identity, invoice status, linked entries, migrations, IPC) are in `.claude/CLAUDE.md` and `.claude/skills/ags-erp-knowledge/references/invariants.md`; this page is about *how work is done*.

## Iron laws
1. **No production code without a failing test first.** Red, then green, then refactor. Code written before its test is deleted and rewritten. (`ags-build`)
2. **No completion claim without fresh evidence.** "Done", "passing" and "fixed" are allowed only with a command run after the last change, its full output read, and the result quoted in `verify-report.md`. A summary line, a lint pass or an agent's report is not evidence. (`ags-verify`)
3. **Every behaviour change maps to an acceptance criterion.** A change with no criterion does not ship; it becomes a question to you. (analyst, reviewer)
4. **Locked baseline tests are read-only for the developer.** A failing baseline test means the code is wrong, or the test is wrong and you say so. Nobody weakens or deletes a test to make code pass. **[hook]**
5. **Application code is edited only inside an open change, in the building stage.** **[hook]**
6. **Nothing visual is built before you approve the demo (G2).** The Jama | Maal side-by-side layout is frozen.
7. **Never touch the live database or the PROD copy.** Tests use temporary databases. **[hook]**
8. **Shipped migrations (v1-v7) are frozen; the next one is appended.** **[hook]** Schema or data changes follow `docs/migrations.md` (backup, throwing post-check, real-copy rehearsal).
9. **No git tags, ever. No push without your direct word.** **[hook asks/denies]**

## Behaviour rules
- **The reviewer is independent.** Fresh context, read-only, a different model. The brief gives it paths and a mode, never the author's reasoning or conclusions.
- **Customer and supplier code is built once, generically.** The real differences become configuration or a slot; never copy a file to make a variant.
- **Look changes are their own slices**, never mixed with a refactor, and each follows the approved demo.
- **Slices are small:** about 20 files / 500 added lines at most, riskiest first.
- **Open the file.** After each stage the conductor opens what was written and checks it; it does not rely on a summary.
- **Ask, don't guess, about:** business and money rules, scope, anything irreversible, anything outside the branch, anything the tracker lists as out of scope (Bill Scanner, Voice, GST, Stock).
- **Decide and log** what is the agent's to decide (technical design, naming); the log is `decisions.md`.
- **Experiment before asking:** a question to you is "A or B, I recommend A", not "what happens if...?".

## Stop conditions and limits
| Situation | Limit | Then |
|---|---|---|
| Same fix attempt | 2 attempts | stop, write the question with evidence |
| A finding fixed and re-checked | 3 cycles | escalate to you with the evidence |
| Question between stages | 2 rounds | escalate to you |
| Irreversible action, push, outside the branch, security-sensitive | always | ask you |
| A hook blocks an action | - | read the reason, fix the cause; never route around it |

## Cost and context rules
- One main agent; one separate agent (the reviewer). Extra agents (read-only exploration on a cheap model, a parallel worktree developer, a third reviewer pass) only when justified in `decisions.md`.
- Stage outputs are short files; summaries to you are five lines or fewer. Large logs stay in files. Pass paths to the reviewer, not pasted documents.
- Gates are natural places to `/clear` and resume with `/ags-deliver continue`.

## Evidence rules
- A green result proves only what it checked: say which paths were tested and which were not. "Not verified" is always allowed; an overstated coverage claim is the worst failure.
- After every write path, check the stored value (a write can report success and store nothing).
- A safety rule's test must be shown to fail when the rule is broken once (QA stage).
