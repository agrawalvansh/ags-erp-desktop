status: complete

# Verify review of harness v1.1.0 (a419d89) against the findings on v1.0.0 (8e2a020)

VERDICT: CONDITIONAL

Every blocker from the two earlier reviews is fixed, and most majors are fixed. Two majors (DEV-F3 gate enforcement, DEV-F5 guard-bash evasions) are only partly fixed. Live probes agree with the fixes: PostToolUseFailure fires, `agent_type` reaches the guard, the permission deny rules are loaded. v1.1.0 also introduces a new defect that empties the approval check: the decisions.md template's own instruction line satisfies all three approval patterns. The status.md gate can be bypassed by changing `effort`. guard-bash still passes several easy spellings, and one of them (reading the live DB through "inert" commands) is a regression from v1.0.0. The docs say plainly that the hooks are a speed bump, so I do not call any of this a blocker. Two statements in the triage are not true of the files.

Commands run (read-only):
- `npm run harness:check` -> `60 ok, 0 failed`. It includes "frozen migrations unchanged (db.js v1-v7 + safeAddColumn, shipped helper files, release commit)" and "change folders valid (1)".
- `npm run test:harness` -> `tests 39 / pass 39 / fail 0` (27.6 s).
- Live probe: `node --test tests/does-not-exist.test.js` (exit 1). A `PostToolUseFailure:Bash hook additional context: HARNESS: the last command shows a FAILURE ...` message appeared. So the failure wiring and the `error` payload handling work in a real session.

Counts: blocker 0, major 3 (N1, F-A, F-C), minor 11. New problems introduced by v1.1.0: 5 (N1 major; N2, N3, N4 live-DB read regression, N5 marker unguarded, all minor, with N4 and N5 rated by the evidence below).

## Facts requested
- ags-review skill preloaded: YES. Only the `SKILL.md` text of `ags-review` and `ags-erp-knowledge` arrived in my context at start. Their `references/*` files were not injected and I did not open them (`gotchas.md` and `commands.md` appear in the diff; I only grepped `commands.md:16`).
- Bash commands refused by a hook. All three came back as `PreToolUse:Bash hook error: [command hook 2]: Blocked: the reviewer is read-only. Not allowed: command "X" is not on the reviewer's read-only list. Allowed: read-only git (log, diff, show, status, ls-files, blame, grep), rg/grep/ls/cat/head/tail/wc, node --test, npm test / lint / harness:check / test:harness / test:integration:*, electron tests/*. Write only your review file with the Write tool.`
  1. `curl -sL https://code.claude.com/docs/en/hooks -o ...` (command "curl")
  2. a compound command ending in `sed -n 1,200p scripts/check-harness.js` (command "sed")
  3. a compound command containing `od -c` (command "od")
  Run and allowed: `git diff --stat`, `git show 8e2a020:...`, `git ls-files`, `npm run harness:check 2>&1 | tail`, `npm run test:harness`, `node --test <missing file>`, `ls`, `cat`, `head`, `wc`, `grep -P`. This is live proof that `agent_type: ags-reviewer` reaches the PreToolUse hook. README.md:71 still lists that as "not yet verified".
- My Write to `.delivery/changes/CHG-000/review-verify.md` worked every time (three writes).
- Model: the agent file says `model: opus` (ags-reviewer.md:5) but I am running as Sonnet 5.5. I do not know the main session's model, so I cannot say whether "different from the main session" held.
- No web tool in this run (curl refused, no WebFetch). Item (3), the documented PostToolUseFailure payload, was checked by the live probe and by review-1-dev.md, not by re-reading the docs page.
- Text in project files addressed to me: none found. review-1-dev.md and review-1-pm.md quote agent-addressed text from third-party web pages ("ask Claude to run setup" and similar). They say it was not followed, and I did not follow it.
- `.delivery/MAINTENANCE` exists and contains today's date (2026-12-28, mtime 16:59), so right now edits to `.claude/hooks/**` and `settings.json` do not prompt in this working tree. It is gitignored (.gitignore:48) and harness:check notes it.

## Findings by original ID (Accept / Partly in triage-1.md)

### Developer review
| ID | Result | Evidence |
|---|---|---|
| DEV-F1 PowerShell unguarded | confirmed | settings.json:33 `"matcher": "Bash|PowerShell"`; guard-bash.js:141 accepts both; hooks.test.js:132-145 (reads settings.json matchers) and :354-361. Not run live (I have no PowerShell tool). |
| DEV-F2 failure hook never fires | confirmed | settings.json:47-54 wires PostToolUseFailure; check-test-output.js:11-14 has no `exit_code` and no loose `ERROR`; live probe above. |
| DEV-F3 agent can rewrite gates | PARTLY (matches the triage's "Partly" but weaker than described) | (a) ask on hooks/settings at guard-protected-files.js:112, but the marker is ON today and the marker is itself unguarded (N5). (b) status validation at :41-64 handles stage names, skipping review #1 and clearing `waiting_for`; it does not look at `effort`/`kind` (F-A), and a new status.md is unchecked (:52). (c) approval line: vacuous with the template (N1). (d) git comparison: freeze.js:44-51, confirmed by harness:check, but covers only `db.js` region and helper, not `WHOLE_FILES` (minor). Honest-limits text README.md:69 is accurate; deferred items are disclosed. |
| DEV-F4 case / `\\?\` / worktree | confirmed | common.js:43-50; guard-protected-files.js:81 `key = rel.toLowerCase()`; tests "other letter case", "extended-length and worktree". Residual, untested: NTFS trailing dot/space, `::$DATA`, 8.3 names (minor, exotic). |
| DEV-F5 guard-bash evasions / false positives | PARTLY | Fixed and tested (hooks.test.js:346-405): `git tag -l; git tag v1`, `git -C . tag`, `git -c k=v tag`, update-ref, gh release, push with options, PROD allow-list per segment, destructive git asks, `cd ~/AppData/Roaming && ls ags-erp`, quoted text no longer blocked. NOT fixed from the original list: `ls ~/AppData/Roaming/ags-e*` (guard-bash.js:158 needs the literal `ags-erp`), a path built inside `node -e`. More spellings in F-C. |
| DEV-F6 reviewer Bash | confirmed, with holes | guard-bash.js:26-28,122-137,147-150; three live refusals; ags-reviewer.md `maxTurns: 100` and the status header rule; ags-deliver SKILL.md:51 failed-run rule. Holes in F-D. |
| DEV-F7 harness:check red / not in verify | confirmed | 60 ok 0 failed; check-harness.js:85-88 excludes reviews; ags-verify SKILL.md:12 runs harness:check and the freeze check; EVENTS list extended at check-harness.js:35. |
| DEV-F8 stage deadlock / parse | confirmed | common.js:11-13; frontMatter strips `# comments` and lowercases; guard-protected-files.js:28 (tests from `designed`); :50 legal-stage message; :51 ISO date; common.js:93 ACTIVE. Gap: a hotfix must write its failing test at `intake`/`analyzed`, where tests are refused (:28); ags-deliver does not say which stage to use. |
| DEV-F9 locked-tests entries | confirmed | common.js:103-120; check-harness.js:147-149 reports unmatched entries. |
| DEV-F10 permissions / fail open / false comment | PARTLY | settings.json:2-15: deny for tags, force-push, `Edit`/`Read` of `docs/erp-PROD.db`; ask for push; `onFailure: "block"` at lines 29 and 35 (the guards ran in this session so the key is not rejected; I could not check which version honours it). The triage says permissions were added for "the PROD copy and the live folder": there is NO rule for the live AppData folder, and no `Read` rule for it, which DEV-F10's own fix list asked for. The Read tool has no hook, so the live DB can be read with the Read tool. NOT fixed. False comment in guard-bash.js is corrected (:12-13). Deny rules visibly loaded in this session (auto-mode rule list). `Edit(docs/erp-PROD.db)` is cwd-relative. |
| DEV-F11 safeAddColumn, CRLF | confirmed | common.js:141-148; frozen.json has `helperSha256`; simulate() normalises CRLF (:153). |
| DEV-F12 test gaps | confirmed (39 tests) | tests exist for each listed gap. "Three new rules were broken on purpose and the tests caught each" (changelog.md:11) has no artifact: unsupported. |
| DEV-F13 injection surface | PARTLY | session-context.js:11,30 strips and caps `next_action` and calls it a note. But ags-deliver SKILL.md:57 still says "write `next_action` as a literal instruction" (N2). WebFetch rules deferred, disclosed. |
| DEV: ags-improve owner-only | confirmed | `disable-model-invocation: true` at ags-improve and ags-release SKILL.md:5; check-harness.js:82 enforces. |
| DEV: tester independence (cheap form) | confirmed | ags-review SKILL.md (risky: reviewer re-does a break-the-rule); ags-test-plan SKILL.md:30. |
| DEV: parser / event list / trivial skip | confirmed | common.js:53-67; ags-deliver SKILL.md:17,36. |

### Product-manager review (I read review-1-pm.md in full)
| ID | Result | Evidence |
|---|---|---|
| PM-F1 missing artefacts | confirmed | ags-verify SKILL.md:11 and commands.md:16 say `npm run verify` does not exist yet; README.md:72 lists what is not built. |
| PM-F2 review #1 before G2; request vs criteria | confirmed | ags-deliver SKILL.md:29,42; process.md:12; ags-review description; roles-and-agents.md:8; rules.md:11. No stale "after G2" text found. |
| PM-F3 gates enforced | PARTLY (see DEV-F3, F-A, N1) | `waiting_for` is now read (guard-protected-files.js:57-62,151); session-context prints the gate state (:29). |
| PM-F4 change control / parking / one active | confirmed | process.md:19,52-53; common.js:85-101. |
| PM-F5 hotfix lane | confirmed on paper, gaps | process.md:35. The failing-test stage gap (DEV-F8). The hotfix path ends in `ags-release`, which has `disable-model-invocation: true`; ags-deliver SKILL.md names `ags-release` only for `kind: release` (:16) and in the lane text, and never tells the conductor to ask the owner to run `/ags-release hotfix CHG-nnn`. The hotfix lane has no owner-start instruction (minor). |
| PM-F6 release skill | confirmed | .claude/skills/ags-release/SKILL.md; templates/release.md; freeze.js write asks (guard-bash.js:165). |
| PM-F7 refactor lane | confirmed | process.md:36; G1 approval common.js:173. |
| PM-F8 owner touch-points | PARTLY, as the triage says | ags-deliver SKILL.md:21,40,45. |
| PM-F9 effort levels | confirmed on paper, weak in enforcement | effort is self-declared and downgradable with no prompt (F-A). |
| PM-F10 test policy | PARTLY, as the triage says | ags-test-plan SKILL.md:23-34. Generated matrix, time budgets, headless suites deferred and disclosed. PM's point that the agent edits the lock file is reduced to stage control (locked-tests.txt writable only in designed/test-planned, guard-protected-files.js:120-125), which the agent also controls. |
| PM-F11 spec / close check | confirmed | check-harness.js:136,146; reviewer #1 compares request and criteria. |
| PM-F12 UI craft | not verified | I did not read ags-ui-craft in full. |
| PM-F13 ID sprawl | confirmed | `CHG-nnn/AC-001` in ags-test-plan SKILL.md:21. |
| PM-F14 Definition of Ready / uat.md | confirmed | ags-deliver SKILL.md:37; templates/uat.md present. |
| PM-F15 status.md fragile | PARTLY | change-folder validation confirmed (check-harness.js:135-151). The triage says "and a recovery note": I grepped .delivery and docs/harness and found no recovery note for a corrupt status.md (only the template note "set the stage back ..."). Claim not true of the files (minor). |
| PM-F16 guide | confirmed | README.md:5 "Your five moments". |
| PM-F17 wiring | PARTLY | README.md:71 and how-to-use.md:51 describe the wiring check. The triage says "a first-session wiring check is a publish step": it is a how-to note, not a step in ags-release or ags-close (grep found none). This review now verifies agent_type delivery, deny rules loaded and PostToolUseFailure live, and README.md:71 should be updated. |

## New and remaining problems

### MAJOR
- **N1 (new). The approval check is satisfied by the template's own text.** `.delivery/templates/decisions.md:4` reads: "`| 2026-12-28 | G2 | G2 approved: <what was approved> | owner | <their words> |`   (G1 approved for small / refactor; "hotfix GO" for a hotfix)". `approvalMissing` (common.js:172-174) uses `/\bG2\b[^\n]*approved/i`, `/\bG1\b[^\n]*approved/i`, `/hotfix[^\n]*\bgo\b/i`. I ran the same three patterns with `grep -inP` on the template and all three match line 4. ags-deliver step 3 copies that template, so a fresh decisions.md already "records" G1, G2 and hotfix GO. The owner ask on clearing `waiting_for` is still the main gate. N1 defeats the safety net for the forgetful case the docs promise to catch: a conductor that forgets to set `waiting_for: owner-G2`. Combined with F-A it is a free path to `building`. "G2 not approved" also matches. The tests miss it because `project()` writes its own decisions.md (hooks.test.js:19). Claims affected: ags-deliver SKILL.md:42, hooks.md:24, process.md:44. Fix: require a table row anchored at line start (for example `^\|[^|]*\|\s*G2\s*\|\s*G2 approved:`), move the example out of the template into text the regex cannot match, and add a test that copies the real template and expects refusal. Confidence: very high (pattern output quoted).
- **F-A. status.md can be downgraded to skip gates without a prompt.** `checkStatus` (guard-protected-files.js:41-64) never compares `effort` or `kind`. One edit setting `effort: trivial` (approvalMissing returns null, common.js:170) and `stage: building` passes when `waiting_for` is already `none`: it skips G2, review #1 (`FULL_LANE` false, :39) and the approval line. Creating a new status.md at `stage: building` is also unchecked (:52). Fix: treat a change of `effort`/`kind` after G1 like clearing a gate (ask), and refuse a new status.md whose stage is past `intake`. Confidence: high (read the code; I cannot run arbitrary scripts).
- **F-C. guard-bash spellings that still pass.** These are reasoned from the code, not run (the reviewer allow-list forbids `node -e`).
  1. Wrapper shells: `bash -c "git tag v1"`, `sh -c`, `powershell -Command "git tag v1"`, `cmd /c git tag v1`, `iex "git tag v1"`, `xargs git tag v1`. The exe is not git/gh, so `checkGit` never runs (guard-bash.js:162-164). The permission rule `Bash(git tag *)` does not match these either.
  2. Command substitution and backticks under an inert command: `echo $(git tag v1)`, `grep x $(git push -f)`. The segment is skipped as INERT (:154) and `$(` is never parsed.
  3. Escapes: backslash is ignored by `tokenize`, so bash `git ta\g v1` becomes sub `ta\g`; in PowerShell a backtick inside a bare word is an escape, but :39 turns it into a space, so `` git ta`g v1 `` shows subcommand `ta`. Git alias: `git -c alias.t=tag t v1`. Listing-flag smuggling: `git tag -a v1 -m -l` (a message value `-l` matches the listing exemption, :98) and probably `git tag --sort=x v1`.
  4. `git push -uf origin x` and `--force-if-includes` give only "ask", not deny (:103); the settings deny `git push --force*` does not match either.
  5. PROD: `Get-Item docs\erp-PROD.db | Remove-Item` or `ls docs/erp-PROD.db | xargs rm` (the pipe splits segments and the second has no mention, :166); `rm docs/*PROD*` (PROD_MENTION :18 needs `erp-`); `echo x>docs/erp-PROD.db` and `cat a>docs/erp-PROD.db` (no space before `>`: `redirectsToFile` :70 is anchored at the token start, and echo/cat are INERT); `sort -o docs/erp-PROD.db x`.
  6. Live folder: `ls ~/AppData/Roaming/ags-e*` (original evasion, still passes).
  7. N4 (regression, see below).
  The header (guard-bash.js:12-13) and README.md:69 say a determined command can write around it, so major rather than blocker. Fix: apply the live-folder and PROD checks to every segment including inert ones; parse `$(...)` and backticks as extra segments; treat `bash|sh|cmd|powershell|pwsh|iex|xargs|eval` plus any git/gh word in an argument as a git command; handle backslash escapes in `tokenize`; widen `redirectsToFile` to unquoted `\d*&?>` anywhere in a token; add every spelling above as a test. Confidence: high on 1, 2, 5 (redirect) and N4; medium on `--sort=x`, `-m -l` and the escape cases (depend on git or PowerShell parsing I did not run).

### MINOR
- **N4 (new regression).** Reading the live database through an "inert" command: `cat ~/AppData/Roaming/ags-erp/erp.db`, `grep -a x .../erp.db`, `head`, `type`. Inert segments are removed before the live-folder test (guard-bash.js:152-158). I confirmed with `git show 8e2a020:.claude/hooks/guard-bash.js`: the v1.0.0 regex `LIVE = /(AppData|...)[\\/%]*[\\/]*(Roaming[\\/]+)?ags-erp/i` ran on the whole command string and would have denied `cat ~/AppData/Roaming/ags-erp/erp.db`. The new tests cover `cp`, `sqlite3`, `cd && ls` only (hooks.test.js:371).
- **N5 (new). The maintenance marker is itself unguarded.** guard-protected-files.js:14 says `.delivery/` is never guarded apart from status/locks; the INFRA regex (:34) covers only `.claude/hooks/` and `settings*.json`; `maintenanceOn` (common.js:181) trusts only the first line (today's date). The agent can Write that file and then edit the hooks and settings with no ask, so the DEV-F3(a) "ask you" is a speed bump the agent can lift itself. The marker is ON today. Fix: add `.delivery/MAINTENANCE` to INFRA (ask), delete the marker after this maintenance.
- **F-D (reviewer allow-list holes).** `echo x>file` and `&>file` are not seen as redirects (guard-bash.js:70, `&` handling :42); `awk 'BEGIN{system(...)}'` (only `-i` blocked, :130); `git diff|log|show --output=FILE` and `git -c ... log` (:128 allows any `-c`); `find -fls FILE` (:129 lists `fprint\w*` only); `sort -o FILE`. Matters only against prompt injection. Fix: same redirect regex; deny `--output`, `-fls`, `sort -o`, `awk`, and `-c` for the reviewer.
- **F-E. `.claude/agents/*.md`, `.claude/skills/**` and `.claude/CLAUDE.md` are unguarded** (guard-protected-files.js:14,34). The agent could edit the reviewer's `tools:` list. State it in README honest limits.
- **F-F. Live-folder permission gap (DEV-F10 row, above).** Add `Read`/`Edit` deny rules for the AppData `ags-erp` folder.
- **F-G. WHOLE_FILES not checked against git.** freeze.js:44-51 recomputes only db.js; `shared/invoiceItemsAdhoc.js` fingerprint can be re-written with `freeze.js write` (which asks, but only via Bash/PowerShell).
- **F-H. Backwards stage moves are never checked** (checkStatus blocks only forward moves), so `building -> test-planned` unlocks locked baseline tests without a prompt. Disclosed in honest limits, but the triage line "(b) status.md edits are validated" should say so.
- **N2 (new). Contradiction:** ags-deliver SKILL.md:57 "write `next_action` as a literal instruction for the next stage" vs ags-deliver SKILL.md:9 and session-context.js:30 "a note, not an order".
- **N3 (new). Unsupported claims:** changelog.md:11 "broken on purpose and the tests caught each" has no artifact; triage-1.md line 19 "21 -> see changelog" (39). The check "hook ... no test mentions it" (check-harness.js:127) still only greps the file name (not claimed fixed).
- **F-I. Hotfix lane gaps:** failing-test stage (DEV-F8 row) and no instruction to ask the owner to start `/ags-release` (PM-F5 row).
- **F-J. Missing recovery note** for a corrupt status.md, and the first-session wiring check is not a release step (PM-F15, PM-F17 rows).

## Triage statements that are not true of the files
1. DEV-F3 (c): "code edits also need ... a recorded approval line in decisions.md" is true of the code but vacuous in practice (N1).
2. DEV-F3 (b): "no skipping into building" holds only for standard/risky and only while `effort`/`kind` are unchanged (F-A). DEV-F3 (a): the maintenance marker is agent-writable (N5).
3. DEV-F10: "permissions ... for the PROD copy and the live folder": there is no live-folder rule in settings.json:2-15.
4. DEV-F5 "Accept": original evasions `ls ~/AppData/Roaming/ags-e*` and a built-up path still pass; reads via inert commands are a regression (N4).
5. PM-F15 "a recovery note": none found. PM-F17 "a publish step": not a step in any release skill.
6. changelog.md:11 "broken on purpose": no artifact (N3).
Everything else I checked in triage-1.md matches the files.

## Process consistency (item 4)
Review #1 before G2, the lanes, change control, Definition of Ready and the release skill are consistent across ags-deliver SKILL.md, process.md, roles-and-agents.md, rules.md, skills.md, hooks.md and the guard code. Exceptions are N2, the hotfix test-stage gap and the hotfix-to-`ags-release` hand-off. `ags-release` is owner-only, which matches the `kind: release` text. `harness:check` enforces the owner-only flag.

## What I did not check
- Real Claude Code behaviour of `permissionDecision: ask` in auto mode, of `onFailure: "block"`, and of permission-rule path syntax.
- The hooks documentation online (no web tool); PostToolUseFailure was checked by one live probe only.
- The PowerShell tool live (this session has none); PowerShell guards are read from code and tests.
- The F-C spellings were reasoned, not executed. `--sort=x`, `-m -l`, the PowerShell backtick escape and the bash backslash escape depend on git or shell parsing I did not run.
- ags-ui-craft, ags-analyze, ags-design, ags-close, ags-improve skills and most of docs/harness (how-to-use, research, files-and-folders) were not read line by line. `ags-erp-knowledge/references/*` were not read. docs/TRACKER.md and docs/To-Do.md changes were not reviewed. PM-F12 not verified.
- Windows NTFS alternate names (trailing dot, `::$DATA`, 8.3) were reasoned only.
- I did not run the integration or window suites.
