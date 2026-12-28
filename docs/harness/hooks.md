# Hooks

A hook is a small script that Claude Code runs automatically at a fixed moment (before an edit, after a command, at session start). Rules written in a skill can be forgotten; a hook cannot. The hooks are plain Node scripts in `.claude/hooks/`, wired in `.claude/settings.json`, with shared code in `.claude/hooks/lib/` and tests in `.claude/hooks/tests/hooks.test.js` (`npm run test:harness`: one case where the rule lets work through and one where it blocks).

How a block works: the hook exits with code 2 and writes the reason, which goes straight back to the agent, so it can fix the cause. A hook never crashes work by accident: on unreadable input it lets the action through, except the frozen-migration check, which "fails closed" (refuses when it cannot be sure).

| Hook | Event | Guards |
|---|---|---|
| `guard-protected-files.js` | before Edit / Write / MultiEdit | database files, reviewer's write scope, frozen migrations, code/test edits by stage, locked baseline tests |
| `guard-bash.js` | before Bash | git tags, pushes, destructive git, the live DB folder, the PROD copy |
| `check-test-output.js` | after Bash | quiet test failures, "0 tests ran" |
| `session-context.js` | session start / resume / clear / compact | loss of state after a break |

### `guard-protected-files.js`
**Listens to:** every Edit, Write and MultiEdit. **Blocks, in this order:**
1. **Database files** (`.db`, `.sqlite`) and anything inside the app's live AppData folder - never written through a tool. (`docs/erp-PROD.db` is the pristine copy of real data; `docs/erp.db` is test data; neither is edited by hand.)
2. **The reviewer agent** writing anywhere except `.delivery/changes/CHG-nnn/review-*.md` or `ac-trace.md`.
3. **Frozen migrations.** The edit is simulated; if the text of `db.js` from `const MIGRATIONS = [` to the end of migration v7 would change, it is refused (appending v8 after it is fine). The shipped helper `shared/invoiceItemsAdhoc.js` cannot be edited at all. If it cannot be checked (the edit does not match the file) it is refused. The fingerprints are in `.claude/hooks/frozen.json`; when a release ships a new migration the manifest is re-written with `node .claude/hooks/lib/freeze.js write <version>` (you approve that).
4. **Application code** (`src/`, `shared/`, `ipcHandlers.js`, `db.js`, `main.cjs`, `preload.js`, `package.json`, build and lint configs, most of `scripts/`) - allowed only while an open change is in stage `building`. With no open change: refused, with instructions to run `ags-deliver`.
5. **Tests** (`tests/`) - allowed in stages `test-planned`, `building`, `verified`; otherwise refused.
6. **Locked baseline tests** (listed in the change's `locked-tests.txt`) - read-only from stage `design-reviewed` on.
**Never guards:** `docs/`, `.claude/`, `.delivery/`, `README`, `scripts/check-harness.js`, anything outside the repository. **Tested by:** the `guard:` cases in `hooks.test.js` (10 cases, including "an edit inside v7 is refused" and "appending v8 is allowed"). I also broke two of its rules on purpose to confirm those tests fail.

### `guard-bash.js`
**Listens to:** every Bash command. **Denies:** `git tag` (no release tags in this project; `git tag -l` is fine); force-push and deleting remote branches; any command that mentions the live app data folder. **Asks you first:** `git push`; destructive git (`reset --hard`, `clean -f`, `branch -D`, `stash drop`, `checkout -- `, `restore .`); any command that mentions `docs/erp-PROD.db` unless it only copies from it, lists it, or is the read-only rehearsal `COMPARE_DB=... npm run report:prod-readiness`. **Tested by:** the `bash:` cases. **Limit:** a safety net, not a security boundary.

### `check-test-output.js`
**Listens to:** the result of Bash commands that look like a test, lint or build (`npm test`, `npm run lint`, `node --test`, `electron tests/...`, `npx vite build`, `npm run harness:check`, ...). **Does:** if the output shows a failure it adds a reminder to the agent's context: this is not done; never edit a locked test, delete a test or loosen an assertion to make it pass; window suites can be flaky, re-run that one alone once. If zero tests ran it says so. It never blocks (the command already ran). **Tested by:** the `post:` cases.

### `session-context.js`
**Listens to:** session start, resume, clear and compact. **Does:** prints the harness version and either "no change is open: code and tests are locked until one is" or the open change's id, title, stage, who is waited for and the next action. Silent in a folder without the harness. **Tested by:** the `session:` case. This is also how you can **check the wiring** after the harness is published: start a new session and look for the `[AGS harness 1.0.0]` message.

## Known gaps (stated honestly)
- Hooks see only the Edit, Write and Bash tools. A shell command such as `sed -i` or a script that rewrites a file bypasses the file guard. Backstops: `npm run harness:check` re-computes the frozen-migration fingerprints (the conductor runs it in `ags-verify`), and reviewer #2 reads the diff.
- No extra permission rules (`permissions.deny`) are configured in v1 as a second wall; the Anthropic docs suggest using the permission system for hard security rules. Proposed for v1.1 once the exact rule syntax is confirmed in a live session.
- The `Stop` hook ("do not finish until checks pass") was considered and left out of v1: a wrong stop hook can trap a session in a loop. The "no claim without fresh evidence" rule lives in `ags-verify` and the reviewer's check instead.
- The wiring (`$CLAUDE_PROJECT_DIR`, `bash` shell on Windows) cannot be exercised from inside the session that wrote it; check it with the session-start message in a new session.
