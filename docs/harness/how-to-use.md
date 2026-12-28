# How to use the harness

## Start a change
Just say what you want ("change the supplier ledger so decimals show an error"), or type the command:

```
/ags-deliver <what you want changed>
```
The conductor opens `CHG-nnn`, saves your words, chooses a kind and an effort level, tells you in one line how many questions and reviews to expect, and then analyses. If it is the first change in a new area it also asks the **check-in question** ("anything else you want here, anything not written anywhere, any research I should use?"). Answer it: this is where requirements that are written nowhere belong.

## At every gate
You get one message that starts with **"What you do next"**, then what is done, the decisions for you (with a recommendation, what you lose with each option, and what happens if you say nothing). Reply in your own words: "approved", "change X", "add requirement Y", or paste your UI/UX research. Silence does not approve anything. When the agent records your approval in `status.md` your screen asks you to confirm: that prompt is part of the approval, so answer it honestly.
When the conversation is long the conductor will suggest:
```
/clear
/ags-deliver continue
```
It re-reads the files and carries on exactly where it stopped.

## Give feedback on a demo or a build (G2 / G3)
Say what you see: "option B but with the balance right-aligned", "this label is too small", "the grid should show 25 rows". Each round is written to `feedback.md`, implemented, and shown again until you accept. The Jama | Maal tables stay exactly as they are. At G4 you follow `uat.md`, the short test script written for you.

## See where things stand, pause, or stop
```
/ags-deliver status      # the active change, its stage and the next action
/ags-deliver park        # put the active change aside (another can be opened)
/ags-deliver cancel      # stop it for good (the reason is logged)
```
`docs/TRACKER.md` shows everything: dashboard, items, your approvals, the release board and the build gate.

## Add a requirement mid-way
Tell the conductor. It goes into the tracker **Inbox** first. If it arrives after you approved the analysis, you get a short impact note (what has to be redone) and choose "add now" or "new change" ([process.md](process.md), change control).

## Something is urgent (a hotfix)
Say so ("the invoice total is wrong in the live shop"). The conductor asks for the reproduction, writes a failing test first, asks you for a "go", fixes, verifies, has the fix reviewed and asks you to accept; then `ags-release` prepares the backup and rollback steps.

## Make a build for the shop
```
/ags-release <version>
```
It checks the build gate, tells you what to back up first, builds and smoke-tests the installer, and writes the release notes. You install it yourself at the shop (gate G5). Nothing is tagged, uploaded or installed by the harness.

## Something looks wrong with the harness itself
Say so ("the hook blocked X wrongly", "the analyst skipped Y"). It is logged in `.delivery/skill-feedback.md`. To fix it, **you** start `/ags-improve` (small patch, version bump, changelog entry, this guide updated); the AI asks you before editing the hook files (they are guarded) and removes the maintenance marker afterwards. Bigger changes (a new agent, a new gate) are proposed to you first.

## Checks you can run yourself
```
npm run harness:check     # structure, docs coverage, wiring, secrets, frozen migrations (also against git), change folders
npm run test:harness      # hook and wiring tests (pass + block case for every rule)
```
To confirm the hooks are active in a new session: the first message shows `[AGS harness 1.1.1]` and whether a change is open. With no change open, an attempt to edit application code is refused with instructions. `/permissions` shows the deny/ask rules (check that the `git tag` and `git push` rules are listed).

## After the harness is published (do this once)
Start a **new** session in the project folder and check three things: (1) the first message shows `[AGS harness 1.1.1]` and "No change is open"; (2) `/permissions` lists the deny rules for `git tag` and force-push and the ask rule for `git push`; (3) asking the AI to edit a file under `src/` is refused with the message about the open change. Tell me if any of the three is missing: that is a wiring problem, not a rule problem. (Tracker item E1-5.)

## What the harness will never do without you
Push, tag, commit (it asks), touch the live database or the PROD copy, change a shipped migration, build a look you have not approved, install anything at the shop, or decide a business/money rule.
