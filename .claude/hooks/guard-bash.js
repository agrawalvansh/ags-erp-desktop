#!/usr/bin/env node
'use strict';
// PreToolUse hook for Bash AND PowerShell (same `command` field). The command is split into simple commands (segments) and each
// is checked on its own, so `git tag -l; git tag v1` or `ls PROD; rm PROD` cannot hide behind a harmless first part. Wrapper shells
// (bash -c, powershell -Command, cmd /c) and $(...) / backtick substitutions are opened and checked the same way.
//   deny : creating git tags (git tag, update-ref refs/tags, gh release), force-push / remote delete / pushing tags,
//          anything that reaches the live app data folder (AppData ... ags-erp), also by reading it with cat/head/type
//   ask  : git push, gh pr merge, destructive git (reset --hard, clean, checkout/restore/switch that discard, stash, branch -D,
//          commit --amend, rebase), a git alias defined on the command line, eval / iex / xargs, re-blessing the frozen manifest,
//          any command that touches docs/erp-PROD.db unless every segment that names it only copies FROM it, lists it, or is the
//          read-only rehearsal script, and any command that names it next to a destructive verb (rm, Remove-Item, mv, sqlite3 ...)
//   reviewer (agent_type ags-reviewer): only a read-only allow-list of commands; no redirects, installs, network or git writes
// Text-only commands (echo, grep, rg, Select-String ...) without a redirect or a substitution are skipped, so quoting these rules in
// notes or tests does not trigger anything. This is a safety net for accidents, NOT a security boundary (a determined command can be
// written around it: shell escapes, aliases, programs that run other programs). The permission rules in settings.json are the second
// wall for tags, force-push and the PROD file; the live folder is covered by this hook only (and the Read tool has no hook).
const C = require('./lib/common');

const TEXT_ONLY = new Set(['echo', 'printf', 'write-output', 'write-host', 'grep', 'rg', 'select-string', 'findstr']);
const GIT_VALUE_OPTS = new Set(['-c', '-C', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--super-prefix', '--config-env']);
const PROD_MENTION = /erp-?p[\w*?.[\]-]*\.db|\bprod[\w*?.]*\.db|\*prod\*|erp-prod/i;
const DESTRUCTIVE = /(^|[\s|;&(])(rm|del|erase|rmdir|remove-item|ri|set-content|add-content|clear-content|out-file|mv|move|move-item|rename-item|ren|truncate|sqlite3|dd|tee|shred|sed|python3?|node)\b/i;
const PROD_OK = [
  /^(cp|copy|copy-item)\s+(-\S+\s+)*["']?[^\s"']*erp-PROD\.db["']?\s+\S+$/i,
  /^(ls|dir|stat|wc|sha256sum|certutil|get-filehash|get-item|test-path|get-childitem)\b[^<>]*$/i,
  /^git\s+(ls-files|check-ignore|status|log)\b/i,
  /^(\w+=\S+\s+)*(npm\s+run\s+report:prod-readiness|node\s+\S*prod-readiness-report\S*)\b/i,
  /^COMPARE_DB=\S*erp-PROD\.db\s+npm\s+run\s+report:prod-readiness\b/i,
];
const WRAPPER_SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh', 'powershell', 'pwsh', 'cmd']);
const ASK_EXES = new Set(['eval', 'iex', 'invoke-expression', 'xargs', 'source']);
const REVIEWER_EXE = new Set(['git', 'rg', 'grep', 'ls', 'dir', 'cat', 'type', 'head', 'tail', 'wc', 'sort', 'uniq', 'diff', 'stat', 'file', 'pwd', 'date', 'echo', 'printf',
  'sha256sum', 'cd', 'true', 'node', 'npm', 'electron', 'get-content', 'get-childitem', 'select-string', 'get-item', 'test-path', 'measure-object', 'write-output', 'find', 'cut', 'tr']);
const REVIEWER_GIT = new Set(['log', 'diff', 'show', 'status', 'ls-files', 'blame', 'rev-parse', 'check-ignore', 'cat-file', 'grep', 'shortlog', 'describe', 'rev-list', 'ls-tree', 'show-ref', 'diff-tree', 'name-rev', 'merge-base']);

/** Heredoc bodies are data (file text), never commands. */
const stripHeredocs = (cmd) => String(cmd).replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\n|$)/g, ' ');

/** Remove heredoc bodies, then split on unquoted ; & | and newlines. Returns [{text, tokens:[{t, quoted}]}]. */
function segments(cmd) {
  const src = stripHeredocs(cmd);
  const segs = []; let cur = ''; let q = null;
  const push = () => { if (cur.trim()) segs.push(cur.trim()); cur = ''; };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) { cur += ch; if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === ';' || ch === '\n' || ch === '\r') { push(); continue; }
    if (ch === '&' || ch === '|') {
      if (src[i - 1] === '>' || src[i + 1] === '>') { cur += ch; continue; } // 2>&1, &>
      if (src[i + 1] === ch) i++;
      push(); continue;
    }
    cur += ch;
  }
  push();
  return segs.map((text) => ({ text, tokens: tokenize(text) }));
}

function tokenize(s) {
  const out = []; let cur = ''; let q = null; let quoted = false;
  const flush = () => { if (cur !== '' || quoted) out.push({ t: cur, quoted }); cur = ''; quoted = false; };
  for (const ch of s) {
    if (q) { if (ch === q) q = null; else cur += ch; continue; }
    if (ch === '"' || ch === "'") { q = ch; quoted = true; continue; }
    if (/\s/.test(ch)) { flush(); continue; }
    cur += ch;
  }
  flush();
  return out;
}

const isAssign = (t) => /^[A-Za-z_][\w]*=/.test(t) || /^\$env:\w+=/i.test(t);

/** True when an unquoted token redirects output to a real file (`> f`, `>f`, `x>f`, `2>f`, `&>f`, `>> f`), not to /dev/null, nul or &1. */
function redirectsToFile(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    const k = tokens[i];
    if (k.quoted) continue;
    const m = /(?:^|[^-=<])(?:&|\d)?>>?(?!&\d)(.*)$/.exec(k.t);
    if (!m) continue;
    const target = m[1] || (tokens[i + 1] ? tokens[i + 1].t : '');
    if (/^(\/dev\/null|nul|\$null)$/i.test(target)) continue;
    return true;
  }
  return false;
}

function parse(seg) {
  let i = 0;
  const tk = seg.tokens;
  while (i < tk.length && (isAssign(tk[i].t) || ['sudo', 'command', 'env', 'time', 'exec', 'nohup'].includes(tk[i].t.toLowerCase()))) i++;
  const exe = (tk[i] ? tk[i].t : '').replace(/^.*[\\/]/, '').replace(/\.(exe|cmd|bat|ps1)$/i, '').toLowerCase();
  const args = tk.slice(i + 1).map((k) => k.t);
  return { exe, args, tokens: tk };
}

const clean = (s) => String(s || '').replace(/[\\`^]/g, '').toLowerCase();

function gitParts(args) {
  let i = 0; const config = [];
  while (i < args.length && args[i].startsWith('-')) {
    if (args[i] === '-c' && args[i + 1]) config.push(args[i + 1]);
    i += GIT_VALUE_OPTS.has(args[i]) ? 2 : 1;
  }
  return { sub: clean(args[i]), rest: args.slice(i + 1), config };
}

function checkGit(args, verdicts) {
  const { sub, rest, config } = gitParts(args);
  const has = (re) => rest.some((a) => re.test(a));
  if (config.some((c) => /^alias\./i.test(c))) verdicts.push(['ask', 'A git alias is defined on the command line (git -c alias.x=...): it can hide what the command really does. Allow only if you know what it runs.']);
  if (sub === 'tag') {
    const listing = rest.length === 0 || has(/^(-l|--list|-n\d*|--contains|--points-at|--merged|--no-merged|--sort=.*|-v|--verify)$/);
    const creating = has(/^(-a|-s|-m|-F|-u|-f|-d|--annotate|--sign|--message|--file|--local-user|--force|--delete)/);
    if (!listing || creating) verdicts.push(['deny', 'Blocked: no git tags are used for releases in this project (owner decision 2026-12-27). Listing tags (git tag -l) is fine.']);
  } else if (sub === 'update-ref' && /refs\/tags/i.test(rest.join(' '))) {
    verdicts.push(['deny', 'Blocked: creating a tag ref (git update-ref refs/tags/...) is the same as git tag; no tags in this project.']);
  } else if (sub === 'push') {
    if (has(/^(-f|--force.*|--delete|-d|--mirror|--tags|--follow-tags)$/) || has(/^-[a-z]*f[a-z]*$/i) || has(/^[:+]/) || has(/^refs\/tags/i)) {
      verdicts.push(['deny', 'Blocked: force-push, deleting remote refs and pushing tags are not allowed from the harness. Ask the owner to do it.']);
    } else verdicts.push(['ask', 'git push publishes work outside this machine. Allow only if the owner asked for this push (and no tag is involved).']);
  } else if (sub === 'reset' && has(/^--hard$/)) verdicts.push(['ask', 'git reset --hard discards uncommitted work. Check what would be lost.']);
  else if (sub === 'clean' && has(/^-\S*[fd]/)) verdicts.push(['ask', 'git clean deletes untracked files. Check what would be lost.']);
  else if (['checkout', 'restore', 'switch'].includes(sub) && (has(/^(-f|--force|--discard-changes|--)$/) || has(/^(\.|:\/)$/))) verdicts.push(['ask', `git ${sub} can discard uncommitted work. Check what would be lost.`]);
  else if (sub === 'stash' && (rest.length === 0 || has(/^(drop|clear|push|save|pop)$/))) verdicts.push(['ask', 'git stash moves or drops uncommitted work. Check what would be lost.']);
  else if (sub === 'branch' && has(/^(-D|-d|--delete|-M|-m)$/)) verdicts.push(['ask', 'This changes or deletes a branch. Check that nothing unpushed is lost.']);
  else if ((sub === 'commit' && has(/^--amend$/)) || ['rebase', 'filter-branch', 'filter-repo'].includes(sub)) verdicts.push(['ask', `git ${sub} rewrites history. Allow only if the owner asked for it.`]);
}

function checkGh(args, verdicts) {
  const a = args.map((x) => x.toLowerCase());
  if (a[0] === 'release' || (a[0] === 'api' && /refs\/tags|\/releases/.test(a.join(' ')) && a.some((x) => /^(-x|--method|-f|--field|--raw-field)$/i.test(x)))) {
    verdicts.push(['deny', 'Blocked: GitHub releases and tags are not used in this project (owner decision 2026-12-27).']);
  } else if (a[0] === 'pr' && ['merge', 'close'].includes(a[1])) verdicts.push(['ask', 'gh pr merge/close changes the remote repository. Allow only on the owner\'s instruction.']);
  else if (a[0] === 'repo' && ['delete', 'archive', 'rename'].includes(a[1])) verdicts.push(['deny', 'Blocked: changing the repository itself is for the owner.']);
}

function reviewerCheck(segs) {
  for (const seg of segs) {
    const { exe, args, tokens } = parse(seg);
    if (!exe) continue;
    if (redirectsToFile(tokens)) return `redirecting output to a file (${seg.text.slice(0, 60)})`;
    if (!REVIEWER_EXE.has(exe)) return `command "${exe}" is not on the reviewer's read-only list`;
    if (args.some((x) => /^--output(=|$)/.test(x))) return 'an --output option writes a file';
    if (exe === 'git') {
      const g = gitParts(args);
      if (!REVIEWER_GIT.has(g.sub)) return `git ${g.sub} is not read-only`;
      if (args.some((x) => /^-c$/.test(x) || /^--(ext-diff|textconv|exec-path)/.test(x))) return 'git -c / --ext-diff can run programs';
    }
    if (exe === 'find' && args.some((x) => /^-(delete|exec|execdir|ok|fprint\w*|fls)$/.test(x))) return 'find that deletes or writes';
    if (exe === 'sort' && args.some((x) => /^(-o|--output.*)$/.test(x))) return 'sort -o writes a file';
    if (exe === 'node' && !(args[0] === '--test' || /^(\.\/)?(scripts\/check-harness\.js|\.claude\/hooks\/lib\/freeze\.js)$/.test(args[0] || '') || args[0] === '--version' || args[0] === '-v')) return 'node may run only --test, scripts/check-harness.js or freeze.js check';
    if (exe === 'npm' && !/^(test|run)$/.test(args[0] || '')) return 'npm may run only test / run <script>';
    if (exe === 'npm' && args[0] === 'run' && !/^(test|lint|lint:a11y|harness:check|test:harness|test:integration[\w:-]*|report:prod-readiness)$/.test(args[1] || '')) return `npm run ${args[1]} is not on the reviewer's list`;
    if (exe === 'electron' && !/^tests[\\/]/.test(args[0] || '')) return 'electron may run only tests/...';
  }
  return null;
}

/** Collect the commands hidden inside $(...) and `...` substitutions. */
function substitutions(cmd) {
  const out = [];
  for (const m of String(cmd).matchAll(/\$\(([^()]*)\)/g)) out.push(m[1]);
  for (const m of String(cmd).matchAll(/`([^`]*)`/g)) out.push(m[1]);
  return out;
}

/** Check one command string (and, recursively, wrapper shells and substitutions). Pushes verdicts. */
function analyze(cmd, verdicts, depth) {
  if (depth > 3) { verdicts.push(['ask', 'This command nests shells too deeply to check. Allow only if you know what it does.']); return; }
  const segs = segments(cmd);
  substitutions(stripHeredocs(cmd)).forEach((s) => analyze(s, verdicts, depth + 1));
  const active = segs.filter((s) => !(TEXT_ONLY.has(parse(s).exe) && !redirectsToFile(s.tokens)));
  const joined = active.map((s) => s.text).join(' ; ');
  // the live app data folder: named directly (AppData/Roaming/ags-erp, %APPDATA%\ags-erp, ~/.config/ags-erp) ...
  const LIVE_DIRECT = /(?:(?:appdata|application support)%?["']?[\\/]+(?:roaming[\\/]+)?|\.config[\\/]+)["']?ags-e/i;
  // ... or built across words: a path/variable that ends AT the app data root, plus an "ags-e..." name as its own word
  // (cd ~/AppData/Roaming && ls ags-erp). The repository path "...\ags-erp-desktop" never matches: it is not a word of its own.
  const ROOT_WORD = /(?:^|[\\/])appdata[\\/]+roaming[\\/]*$|^["']?(?:%appdata%|\$env:appdata|\$appdata|~[\\/]\.config|\$home[\\/]\.config|\$\{?home\}?[\\/]\.config)["']?[\\/]*$|(?:^|[\\/])application support[\\/]*$/i;
  const words = active.flatMap((s) => s.tokens.map((k) => String(k.t).replace(/^["']+|["']+$/g, '')));
  const rootWord = words.some((w) => ROOT_WORD.test(w));
  const nameWord = words.some((w) => /^(?:\.[\\/])?ags-e/i.test(w));
  if (LIVE_DIRECT.test(joined) || (rootWord && nameWord)) {
    verdicts.push(['deny', 'Blocked: this command reaches the live app data folder (AppData ... ags-erp), also by reading it. Harness rule: never touch the live database. Work on a copy (tests build their own temporary DB).']);
  }
  let prodSeen = false;
  for (const seg of active) {
    const { exe, args } = parse(seg);
    if (exe === 'git') checkGit(args, verdicts);
    else if (exe === 'gh') checkGh(args, verdicts);
    else if (WRAPPER_SHELLS.has(exe)) {
      const i = args.findIndex((x) => /^(-c|-command|-encodedcommand|\/c|\/k)$/i.test(x));
      if (i >= 0 && /^-encodedcommand$/i.test(args[i])) verdicts.push(['ask', 'An encoded PowerShell command cannot be checked. Allow only if you know what it does.']);
      else if (i >= 0) analyze(args.slice(i + 1).join(' '), verdicts, depth + 1);
    } else if (ASK_EXES.has(exe)) verdicts.push(['ask', `${exe} runs text as a command, which cannot be checked. Allow only if you know what it does.`]);
    if (/freeze\.js\s+write/i.test(seg.text)) verdicts.push(['ask', 'This re-writes the frozen-migration manifest (.claude/hooks/frozen.json): it declares a migration as shipped. Allow only when a release has shipped and the owner said so.']);
    if (PROD_MENTION.test(seg.text)) {
      prodSeen = true;
      if (!PROD_OK.some((re) => re.test(seg.text.trim()))) verdicts.push(['ask', 'This command mentions docs/erp-PROD.db, the pristine copy of real data. Allow it only if it merely reads or copies the file. Never write to it.']);
    }
  }
  if (prodSeen && DESTRUCTIVE.test(joined)) verdicts.push(['ask', 'This command names docs/erp-PROD.db together with a command that can change or delete files. Allow only if it cannot modify the PROD copy.']);
}

function run() {
  const input = C.readInput();
  if (!['Bash', 'PowerShell'].includes(input.tool_name)) return;
  const cmd = String((input.tool_input && input.tool_input.command) || '');
  if (!cmd.trim()) return;

  if (input.agent_type === 'ags-reviewer') {
    const why = reviewerCheck(segments(cmd));
    if (why) C.deny(`Blocked: the reviewer is read-only. Not allowed: ${why}. Allowed: read-only git (log, diff, show, status, ls-files, blame, grep), rg/grep/ls/cat/head/tail/wc, node --test, npm test / lint / harness:check / test:harness / test:integration:*, electron tests/*. Write only your review file with the Write tool.`);
  }
  const verdicts = [];
  analyze(cmd, verdicts, 0);
  const deny = verdicts.find((v) => v[0] === 'deny');
  if (deny) C.deny(deny[1]);
  const ask = verdicts.find((v) => v[0] === 'ask');
  if (ask) C.ask(ask[1]);
}

if (require.main === module) run();
module.exports = { segments, tokenize, parse, gitParts, redirectsToFile, analyze };
