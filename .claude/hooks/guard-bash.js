#!/usr/bin/env node
'use strict';
// PreToolUse hook for Bash AND PowerShell (same `command` field). The command is split into simple commands (segments) and each
// is checked on its own, so `git tag -l; git tag v1` or `ls PROD; rm PROD` cannot hide behind a harmless first part.
//   deny : creating git tags (git tag, update-ref refs/tags, gh release), force-push / remote delete / pushing tags,
//          anything that reaches the live app data folder (AppData ... ags-erp)
//   ask  : git push, gh pr merge, destructive git (reset --hard, clean, checkout/restore/switch that discard, stash, branch -D,
//          commit --amend, rebase), re-blessing the frozen manifest, any command that touches docs/erp-PROD.db unless every
//          segment that mentions it only copies FROM it, lists it, or is the read-only rehearsal script
//   reviewer (agent_type ags-reviewer): only a read-only allow-list of commands; no redirects, installs, network or git writes
// Text-only commands (echo, grep, rg, Select-String ...) without a redirect are skipped, so quoting these rules in notes or
// tests does not trigger anything. This is a safety net for accidents, NOT a security boundary (a determined command can be
// written around it); permission rules in settings.json are the second wall.
const C = require('./lib/common');

const INERT = new Set(['echo', 'printf', 'write-output', 'write-host', 'grep', 'rg', 'select-string', 'findstr', 'cat', 'type', 'head', 'tail', 'wc', 'sort', 'uniq']);
const GIT_VALUE_OPTS = new Set(['-c', '-C', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--super-prefix', '--config-env']);
const PROD_MENTION = /erp-p[\w*?.[\]-]*\.db|erp-prod/i;
const PROD_OK = [
  /^(cp|copy|copy-item)\s+(-\S+\s+)*["']?[^\s"']*erp-PROD\.db["']?\s+\S+$/i,
  /^(ls|dir|stat|wc|sha256sum|certutil|get-filehash|get-item|test-path|get-childitem)\b[^<>]*$/i,
  /^git\s+(ls-files|check-ignore|status|log)\b/i,
  /^(\w+=\S+\s+)*(npm\s+run\s+report:prod-readiness|node\s+\S*prod-readiness-report\S*)\b/i,
  /^COMPARE_DB=\S*erp-PROD\.db\s+npm\s+run\s+report:prod-readiness\b/i,
];
const REVIEWER_EXE = new Set(['git', 'rg', 'grep', 'ls', 'dir', 'cat', 'type', 'head', 'tail', 'wc', 'sort', 'uniq', 'diff', 'stat', 'file', 'pwd', 'date', 'echo', 'printf',
  'sha256sum', 'cd', 'true', 'node', 'npm', 'electron', 'get-content', 'get-childitem', 'select-string', 'get-item', 'test-path', 'measure-object', 'write-output', 'find', 'awk', 'cut', 'tr']);
const REVIEWER_GIT = new Set(['log', 'diff', 'show', 'status', 'ls-files', 'blame', 'rev-parse', 'check-ignore', 'cat-file', 'grep', 'shortlog', 'describe', 'rev-list', 'ls-tree', 'show-ref', 'diff-tree', 'name-rev', 'merge-base']);

/** Remove heredoc bodies, then split on unquoted ; & | and newlines. Returns [{text, tokens:[{t, quoted}]}]. */
function segments(cmd) {
  const src = String(cmd).replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\n|$)/g, ' ');
  const segs = []; let cur = ''; let q = null;
  const push = () => { if (cur.trim()) segs.push(cur.trim()); cur = ''; };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) { cur += ch; if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '`') { cur += ' '; continue; }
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
function redirectsToFile(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    const k = tokens[i];
    if (k.quoted) continue;
    const m = /^(\d*)>>?(.*)$/.exec(k.t);
    if (!m) continue;
    const target = m[2] || (tokens[i + 1] ? tokens[i + 1].t : '');
    if (/^&\d$/.test(target) || /^(\/dev\/null|nul|\$null)$/i.test(target)) continue;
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

function gitParts(args) {
  let i = 0;
  while (i < args.length && args[i].startsWith('-')) { i += GIT_VALUE_OPTS.has(args[i]) ? 2 : 1; }
  return { sub: (args[i] || '').toLowerCase(), rest: args.slice(i + 1) };
}

function checkGit(args, verdicts) {
  const { sub, rest } = gitParts(args);
  const has = (re) => rest.some((a) => re.test(a));
  if (sub === 'tag') {
    const listing = rest.length === 0 || has(/^(-l|--list|-n\d*|--contains|--points-at|--merged|--no-merged|--sort=.*|-v|--verify)$/);
    if (!listing) verdicts.push(['deny', 'Blocked: no git tags are used for releases in this project (owner decision 2026-12-27). Listing tags (git tag -l) is fine.']);
  } else if (sub === 'update-ref' && /refs\/tags/i.test(rest.join(' '))) {
    verdicts.push(['deny', 'Blocked: creating a tag ref (git update-ref refs/tags/...) is the same as git tag; no tags in this project.']);
  } else if (sub === 'push') {
    if (has(/^(-f|--force|--force-with-lease.*|--delete|-d|--mirror|--tags|--follow-tags)$/) || has(/^[:+]/) || has(/^refs\/tags/i)) {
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
  if (a[0] === 'release' || (a[0] === 'api' && /refs\/tags|\/releases/.test(a.join(' ')) && a.some((x) => /^(-x|--method|-f|-F|--field|--raw-field)$/i.test(x)))) {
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
    if (exe === 'git' && !REVIEWER_GIT.has(gitParts(args).sub)) return `git ${gitParts(args).sub} is not read-only`;
    if (exe === 'find' && args.some((x) => /^-(delete|exec|execdir|ok|fprint\w*)$/.test(x))) return 'find with -delete/-exec';
    if (exe === 'awk' && args.some((x) => /^-i$/.test(x))) return 'awk -i';
    if (exe === 'node' && !(args[0] === '--test' || /^(\.\/)?(scripts\/check-harness\.js|\.claude\/hooks\/lib\/freeze\.js)$/.test(args[0] || '') || args[0] === '--version' || args[0] === '-v')) return 'node may run only --test, scripts/check-harness.js or freeze.js check';
    if (exe === 'npm' && !/^(test|run)$/.test(args[0] || '')) return 'npm may run only test / run <script>';
    if (exe === 'npm' && args[0] === 'run' && !/^(test|lint|lint:a11y|harness:check|test:harness|test:integration[\w:-]*|report:prod-readiness)$/.test(args[1] || '')) return `npm run ${args[1]} is not on the reviewer's list`;
    if (exe === 'electron' && !/^tests[\\/]/.test(args[0] || '')) return 'electron may run only tests/...';
  }
  return null;
}

function run() {
  const input = C.readInput();
  if (!['Bash', 'PowerShell'].includes(input.tool_name)) return;
  const cmd = String((input.tool_input && input.tool_input.command) || '');
  if (!cmd.trim()) return;
  const segs = segments(cmd);
  const verdicts = [];

  if (input.agent_type === 'ags-reviewer') {
    const why = reviewerCheck(segs);
    if (why) C.deny(`Blocked: the reviewer is read-only. Not allowed: ${why}. Allowed: read-only git (log, diff, show, status, ls-files, blame, grep), rg/grep/ls/cat/head/tail/wc, node --test, npm test / lint / harness:check / test:harness / test:integration:*, electron tests/*. Write only your review file with the Write tool.`);
  }

  const active = segs.filter((s) => {
    const { exe } = parse(s);
    return !(INERT.has(exe) && !redirectsToFile(s.tokens));
  });
  const joined = active.map((s) => s.text).join(' ; ');
  // the live app data folder, also when the path is built across several commands (cd ~/AppData/Roaming && ls ags-erp)
  if (/(appdata|application support|\.config)/i.test(joined) && /ags-erp|[\\/]erp\.db\b/i.test(joined)) {
    verdicts.push(['deny', 'Blocked: this command reaches the live app data folder (AppData ... ags-erp). Harness rule: never touch the live database. Work on a copy (tests build their own temporary DB).']);
  }
  for (const seg of active) {
    const { exe, args } = parse(seg);
    if (exe === 'git') checkGit(args, verdicts);
    else if (exe === 'gh') checkGh(args, verdicts);
    if (/freeze\.js\s+write/i.test(seg.text)) verdicts.push(['ask', 'This re-writes the frozen-migration manifest (.claude/hooks/frozen.json): it declares a migration as shipped. Allow only when a release has shipped and the owner said so.']);
    if (PROD_MENTION.test(seg.text) && !PROD_OK.some((re) => re.test(seg.text.trim()))) {
      verdicts.push(['ask', 'This command mentions docs/erp-PROD.db, the pristine copy of real data. Allow it only if it merely reads or copies the file. Never write to it.']);
    }
  }
  const deny = verdicts.find((v) => v[0] === 'deny');
  if (deny) C.deny(deny[1]);
  const ask = verdicts.find((v) => v[0] === 'ask');
  if (ask) C.ask(ask[1]);
}

if (require.main === module) run();
module.exports = { segments, tokenize, parse, gitParts };
