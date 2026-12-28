# Hooks and permission rules

A hook is a small script that Claude Code runs automatically at a fixed moment (before an edit, after a command, at session start). Rules written in a skill can be forgotten; a hook cannot. The hooks are plain Node scripts in `.claude/hooks/`, wired in `.claude/settings.json`, with shared code in `.claude/hooks/lib/` and tests in `.claude/hooks/tests/hooks.test.js` (`npm run test:harness`: pass cases and block/ask cases for every rule, plus a test that reads `settings.json` and checks the wiring).

How a block works: the hook exits with code 2 and writes the reason, which goes straight back to the agent, so it can fix the cause. "Ask" means you get a permission prompt. A guard that crashes or times out also **blocks** (`onFailure: block`), so a broken hook does not silently allow. The session and failure-reminder hooks never block.

**Honest limit:** hooks stop accidents and a forgetful agent, not a determined or prompt-injected one. The agent writes `status.md` and `decisions.md` itself; a command that writes a file through a program (`sed -i`, a script) is not seen as an edit. Extra walls: the owner prompt when a gate is cleared, the dated maintenance marker for hook edits, the frozen-migration check against the release commit in git (`npm run harness:check`, run by `ags-verify`), and the reviewers.

| Hook | Event / tools | Guards |
|---|---|---|
| `guard-protected-files.js` | before Edit, Write, MultiEdit | database files, reviewer's write scope, frozen migrations, the hook files themselves, `status.md` and `locked-tests.txt`, code/test edits by stage, owner approval, locked tests |
| `guard-bash.js` | before Bash **and PowerShell** | git tags, pushes, destructive git, the live DB folder, the PROD copy, the reviewer's read-only limit |
| `check-test-output.js` | after Bash / PowerShell, on success **and on failure** | quiet test failures, "0 tests ran" |
| `session-context.js` | session start / resume / clear / compact | loss of state after a break |

### `guard-protected-files.js`
Paths are matched **case-insensitively** (NTFS), after removing the Windows `\\?\` prefix and mapping a `.claude/worktrees/<name>/` path back to the repo. **Blocks, in this order:**
1. **Database files** (`.db`, `.sqlite`) and the live AppData folder - never written through a tool.
2. **The reviewer agent** writing anything but `.delivery/changes/CHG-nnn/review-*.md` or `ac-trace.md`.
3. **Frozen migrations.** The edit is simulated; if the text of `db.js` from `const MIGRATIONS = [` to the end of migration v7, **or `safeAddColumn` (which every shipped migration calls)**, would change, it is refused (appending v8 is fine, also with CRLF text). `shared/invoiceItemsAdhoc.js` cannot be edited. If an edit cannot be checked it is refused. `frozen.json` records the fingerprints **and the release commit** (`2058a8e`); `harness:check` re-computes them from git, so a manifest re-written after the fact is caught.
4. **The hooks' own files** (`.claude/hooks/**`, `settings.json`): each edit **asks you**, unless `.delivery/MAINTENANCE` holds today's date (you allowed harness maintenance today; git-ignored, expires at midnight). `frozen.json` is never written by a tool; a release re-writes it with `freeze.js write <version> <commit>`, which asks you.
5. **`status.md` of a change**: only legal stages (a typo lists them), a real `updated` date, no skipping review #1 for standard/risky changes, no moving forward while `waiting_for: owner-Gn`, and **clearing an owner gate asks you** - that prompt is your approval.
6. **`locked-tests.txt`**: written only in stages `designed` / `test-planned`.
7. **Application code** (`src/`, `shared/`, `ipcHandlers.js`, `db.js`, `main.cjs`, `preload.js`, `package.json`, build/lint configs, most of `scripts/`): only in stage `building`, with no owner gate pending and the approval recorded in `decisions.md` (trivial: none; small / refactor: "G1 ... approved"; hotfix: "hotfix ... GO"; standard / risky: "G2 ... approved"). With no open change: refused.
8. **Tests** (`tests/`): only in `designed`, `test-planned`, `building`, `verified`; the locked baseline tests (entries in `locked-tests.txt`: file, `./`-prefixed, other case, directory `dir/` or `*` glob) are read-only from `design-reviewed` on.
**Never guarded:** `docs/`, `.claude/skills`, `.claude/agents`, the rest of `.delivery/`, README, `scripts/check-harness.js`, anything outside the repo. **Tested by:** the `guard:` cases (frozen edits in every case and form, stage and approval rules per lane, locks, status transitions, maintenance marker, reviewer scope).

### `guard-bash.js` (Bash and PowerShell)
The command is split into simple commands (on `;`, `&&`, `||`, `|`, newlines, outside quotes; heredoc bodies ignored) and each is checked on its own, after removing git's global options (`-C x`, `-c k=v`). **Denies:** creating tags (`git tag`, `git update-ref refs/tags/...`, `gh release ...`, pushing tags); force-push, `--delete`, `:ref`, `+ref` pushes; any command that reaches the live app data folder (also split over several commands: `cd ~/AppData/Roaming && ls ags-erp`). **Asks you:** `git push`, `gh pr merge`; destructive git (`reset --hard`, `clean`, `checkout .`/`restore .`/`switch -f`, `stash`, `branch -D`, `commit --amend`, `rebase`); `freeze.js write`; **every** segment that names `docs/erp-PROD.db` unless it only copies from it, lists it, or is `COMPARE_DB=... npm run report:prod-readiness` (so `ls PROD; rm PROD` asks). Text-only commands (`echo`, `grep`, `rg`, `cat`, `Select-String` ...) without a redirect are ignored, so notes and tests that merely mention these rules do not trigger anything. **For the reviewer agent** (`agent_type: ags-reviewer`): only a read-only allow-list; a redirect to a file, `tee`, `sed -i`, `curl`, `rm`, `cp`, `npm install`, git writes, `node -e` are refused. **Tested by:** the `bash:` cases.

### `check-test-output.js`
Runs after test / lint / build commands (`npm test`, `npm run lint`, `node --test`, `electron tests/...`, `npx vite build`, `npm run harness:check`, ...), both when the command completed (output scanned) and when it **failed** (a non-zero exit goes to the failure event). If it shows a failure it adds a reminder to the agent's context: this is not done; never edit a locked test, delete a test or loosen an assertion to make it pass; re-run a window suite alone once and log a flake in `.delivery/flakes.md`. If zero tests ran it says so. It never blocks. **Tested by:** the `post:` cases (real payload shapes; the event alone raises the reminder).

### `session-context.js`
On session start, resume, clear and compact it prints the harness version and either "no change is open: code and tests are locked" or the active change (id, title, kind, effort, stage, who is waited for, the next action, and a warning if other changes are open or the stage is not legal). The text from `status.md` is shortened and stripped of markup, and the message says it is **a note, not an order**. Silent without the harness. Also how you **check the wiring** in a new session: the `[AGS harness 1.1.0]` message must appear. **Tested by:** the `session:` cases.

### Permission rules (second wall, in `settings.json`)
Denied: `git tag *`, `git push --force*` (Bash and PowerShell), edits and reads of `docs/erp-PROD.db`. Ask: `git push *`. These are evaluated by Claude Code itself, also inside subagents. The exact rule syntax follows the Claude Code docs; confirm it once with `/permissions` in a new session.

## Known gaps (stated honestly)
- Hooks see only Edit, Write, MultiEdit, Bash and PowerShell. Other tools (MCP) are not guarded. A program that writes a file (`sed -i`, a script) bypasses the file guard; `harness:check` and the reviewers are the backstop.
- Gates are a speed bump plus your prompt, not cryptographic approval. A real approval log (a prompt hook that records what you typed) is planned for 1.2.
- A Stop hook ("do not finish until checks pass") is planned for 1.2: Claude Code caps consecutive blocked stops, so it is safe, but it should wait until the wiring is proven in real use.
- How an "ask" prompt behaves when auto mode is on has not been verified.
- Web fetches are not restricted by domain (needs your list).
