# Mutation log 1

A hook test is only worth something if it fails when the rule is broken. Each row below: the rule was broken on purpose, the hook tests were run, the rule was restored (clean run afterwards).

## Round 1 (v1.1.0)

| Rule broken on purpose | Tests that failed | Verdict |
|---|---|---|
| Path comparison made case-sensitive again | 9 | caught |
| Bash guard looks only at the first command of a chain | 2 | caught |
| The failure-event shape (PostToolUseFailure) ignored | 0 at first | **NOT caught** - an isolating test was added (opaque error text); the mutation is then caught |

## Round 2 (v1.1.1)

| Rule broken on purpose | Tests that failed | Verdict |
|---|---|---|
| Loosened approval check (decisions template line counts as approval) | 2 | caught |
| Effort/kind change after analysis no longer asks | 1 | caught |
| Wrapper shells (`bash -c`, `pwsh -c`, `cmd /c`) not opened | 1 | caught |
| Reader check for `cat`/`head`/`type` of the live DB disabled | 0 | not caught: the check was **redundant** (and matched the repository path by mistake). It was deleted; the live-folder rule now covers it |
| `$( )` / backticks scanned in the raw command (heredoc text counted as a command) | 1 | caught |
| Final clean run | 47 pass, 0 fail | restored |

## Round 3 (v1.1.1, live-folder false positive)

The old live-folder rule denied any command that mentioned both "AppData" (for example the scratch folder) and "ags-erp" (the repository folder name). Replaced by (a) a direct path match (`AppData/Roaming/ags-erp`, `%APPDATA%\ags-erp`, `~/.config/ags-erp`) and (b) a chained match (a word that ends at the app data root plus a separate word starting `ags-e`). New test: repository path plus AppData temp path passes; `cd ~/AppData/Roaming && ls ags-erp`, `cd %APPDATA% && dir ags-erp` still denied.

| Rule broken on purpose | Tests that failed | Verdict |
|---|---|---|
| Chained match disabled | 2 | caught |
| Direct match disabled | 3 | caught |
| Final clean run | 48 pass, 0 fail | restored |

## Round 4 (v1.2.0: checks added to `scripts/check-harness.js`)
These are checks of the harness, not hook tests; each was proven with a throw-away fixture (deleted afterwards).

| Rule | Case | Result |
|---|---|---|
| A refactor slice report must show size, reuse search and coverage | label missing | FAIL (as intended) |
| same | template with its rows left empty | FAIL: the first version of the check only looked for the label and the empty template passed it (found by the confirming review); fixed to require a filled value cell |
| same | rows filled | passes |
| Version strings in the owner guide match `HARNESS.md` | `[AGS harness 1.1.1]` put back into `hooks.md` | FAIL, then restored |
The first version of this check also caught real stale `1.1.1` strings in the README and how-to-use before they were fixed.
