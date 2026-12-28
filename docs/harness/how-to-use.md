# How to use the harness

## Start a change
Just say what you want ("change the supplier ledger so decimals show an error"), or type the command:

```
/ags-deliver <what you want changed>
```
The conductor opens `CHG-nnn`, saves your words, picks an effort level and asks the **G0 check-in** question. Answer it (anything not written anywhere belongs here). Then it analyses and stops at **G1**.

## At every gate
You get one message: Done / Decisions for you / What I need. Reply in your own words: "approved", "change X", "add requirement Y", or paste your UI/UX research. Silence does not approve anything. After a gate it is a good moment to clear the conversation:

```
/clear
/ags-deliver continue
```
The conductor re-reads the files and carries on exactly where it stopped.

## Give feedback on a demo or a build (G2 / G3)
Say what you see: "option B but with the balance right-aligned", "this label is too small", "the grid should show 25 rows". Each round is written to `feedback.md`, implemented, and shown again until you accept. For the Jama | Maal tables: they stay exactly as they are.

## See where things stand
`/ags-deliver status` (or `continue`) prints the open change, its stage and the next action. `docs/TRACKER.md` shows everything: dashboard, items, your approvals, the release board and the build gate.

## Add a requirement mid-way
Tell the conductor; it goes into the tracker **Inbox** first, then into the right change (or a new one).

## Something looks wrong with the harness itself
Say so ("the hook blocked X wrongly", "the analyst skipped Y"). It is logged in `.delivery/skill-feedback.md` and fixed with the `ags-improve` skill (small patch, version bump, changelog entry, this guide updated). Bigger changes (a new agent, a new gate) are proposed to you first.

## Checks you can run yourself
```
npm run harness:check     # structure, docs coverage, secrets, frozen migrations
npm run test:harness      # hook tests (pass + block case for every rule)
```
To confirm the hooks are active after the harness is published, start a new session: the first message shows `[AGS harness 1.0.0]` and whether a change is open. With no change open, an attempt to edit application code is refused with instructions.

## What the harness will never do without you
Push, tag, commit (it asks), touch the live database or the PROD copy, change a shipped migration, build a look you have not approved, or decide a business/money rule.
