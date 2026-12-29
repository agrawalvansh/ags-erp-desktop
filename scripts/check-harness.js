#!/usr/bin/env node
'use strict';
// Structure check for the AGS harness.   npm run harness:check     (exit 1 when anything is wrong)
// Checks: version/changelog, agents and skills (front matter, size, documented, names resolve), hooks (wired, documented, tested),
// settings wiring (matchers cover Bash AND PowerShell, failure event, permissions), templates, the guide in docs/harness,
// markdown links, secrets, the frozen-migration manifest (working files AND the release commit in git), every change folder,
// and that the maintenance marker is not committed. A skill, agent or hook without a doc entry fails here, so the guide cannot drift.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const C = require('../.claude/hooks/lib/common');
const freeze = require('../.claude/hooks/lib/freeze');

const root = path.join(__dirname, '..');
const rd = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const exists = (...p) => fs.existsSync(path.join(root, ...p));
const results = [];
const fail = (msg) => results.push({ ok: false, msg });
const pass = (msg) => results.push({ ok: true, msg });
const ls = (dir) => { try { return fs.readdirSync(path.join(root, dir)); } catch { return []; } };
const walk = (dir) => {
  const out = [];
  for (const n of ls(dir)) {
    const rel = path.join(dir, n);
    if (fs.statSync(path.join(root, rel)).isDirectory()) out.push(...walk(rel)); else out.push(rel);
  }
  return out;
};
const fwd = (p) => p.replace(/\\/g, '/');

const DOCS = ['README', 'process', 'roles-and-agents', 'skills', 'hooks', 'rules', 'files-and-folders', 'how-to-use', 'research', 'changelog'];
const TEMPLATES = ['request.md', 'status.md', 'spec.md', 'uat.md', 'design.md', 'test-plan.md', 'slice-report.md', 'verify-report.md', 'qa-results.md', 'review.md',
  'feedback.md', 'decisions.md', 'defects.md', 'handoff.md', 'release.md', 'adr.md', 'locked-tests.txt'];
const MODELS = /^(sonnet|opus|haiku|fable|inherit|claude-[\w.-]+)$/;
const EVENTS = ['SessionStart', 'SessionEnd', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'Stop', 'SubagentStart', 'SubagentStop', 'UserPromptSubmit', 'PreCompact',
  'PermissionRequest', 'PermissionDenied', 'Notification'];
// names that look like skills but are not (the app itself is called ags-erp)
const NOT_SKILLS = new Set(['ags-erp', 'ags-erp-desktop']);
// the skills that only the owner may start
const OWNER_ONLY = ['ags-improve', 'ags-release', 'ags-write-skill'];

// ---- docs exist
for (const d of DOCS) (exists('docs', 'harness', d + '.md') ? pass : fail)(`docs/harness/${d}.md ${exists('docs', 'harness', d + '.md') ? 'present' : 'MISSING'}`);
const doc = (n) => (exists('docs', 'harness', n + '.md') ? rd('docs', 'harness', n + '.md') : '');

// ---- version + changelog
let version = null;
try { version = /^\*\*Version:\*\*\s*(\S+)/m.exec(rd('.claude', 'HARNESS.md'))[1]; pass(`HARNESS.md version ${version}`); } catch { fail('.claude/HARNESS.md missing or has no "**Version:** x.y.z" line'); }
if (version) (doc('changelog').includes('## ' + version) ? pass : fail)(`docs/harness/changelog.md has a "## ${version}" entry`);
// version strings quoted in the owner-facing guide must match HARNESS.md (the session hook prints this version; the wiring check compares it)
if (version) {
  const stale = [];
  for (const f of walk('docs/harness').filter((x) => x.endsWith('.md') && !/changelog|[\\/]reviews[\\/]|research/.test(x))) {
    for (const m of rd(f).matchAll(/\[AGS harness (\d+\.\d+\.\d+)\]|\*\*Version (\d+\.\d+\.\d+)\*\*|Honest limits \(v(\d+\.\d+\.\d+)\)/g)) {
      const v = m[1] || m[2] || m[3];
      if (v !== version) stale.push(`${fwd(f)} says ${v}`);
    }
  }
  (stale.length ? fail : pass)(stale.length ? `stale version strings: ${stale.join('; ')}` : 'version strings in docs/harness match HARNESS.md');
}

// ---- agents
const agents = ls('.claude/agents').filter((f) => f.endsWith('.md'));
if (!agents.length) fail('no agent files in .claude/agents');
for (const f of agents) {
  const name = f.replace(/\.md$/, '');
  const fm = C.frontMatter(rd('.claude', 'agents', f));
  const problems = [];
  if (fm.name !== name) problems.push(`name "${fm.name}" must equal the file name`);
  if (!fm.description || fm.description.length < 40) problems.push('description too short');
  if (!fm.tools) problems.push('tools missing (an agent should list its tools explicitly)');
  if (!MODELS.test(fm.model || '')) problems.push(`model "${fm.model}" not recognised`);
  if (!doc('roles-and-agents').includes('`' + name + '`')) problems.push('not documented in docs/harness/roles-and-agents.md');
  const text = rd('.claude', 'agents', f);
  for (const m of text.matchAll(/^\s+-\s+(ags-[\w-]+)\s*$/gm)) if (!exists('.claude', 'skills', m[1], 'SKILL.md')) problems.push(`preloads unknown skill ${m[1]}`);
  (problems.length ? fail : pass)(`agent ${name}${problems.length ? ': ' + problems.join('; ') : ''}`);
}

// ---- skills (only the harness's own: ags-*)
const skills = ls('.claude/skills').filter((d) => d.startsWith('ags-'));
const skillNames = new Set(skills);
for (const s of skills) {
  const file = path.join('.claude', 'skills', s, 'SKILL.md');
  const problems = [];
  if (!exists(file)) { fail(`skill ${s}: SKILL.md missing`); continue; }
  const text = rd(file);
  const fm = C.frontMatter(text);
  if (fm.name !== s) problems.push(`name "${fm.name}" must equal the folder name`);
  if (!fm.description || fm.description.length < 40) problems.push('description too short');
  const lines = text.split(/\r?\n/).length;
  if (lines >= 500) problems.push(`${lines} lines (limit 500)`);
  if (!doc('skills').includes('`' + s + '`')) problems.push('not documented in docs/harness/skills.md');
  if (OWNER_ONLY.includes(s) && !/disable-model-invocation:\s*true/.test(text)) problems.push('must be owner-only (disable-model-invocation: true)');
  (problems.length ? fail : pass)(`skill ${s} (${lines} lines)${problems.length ? ': ' + problems.join('; ') : ''}`);
}
// every ags-* token in skills and the guide must be a real skill / agent (catches typos). Review reports and change folders are records, not instructions.
const known = new Set([...skillNames, ...agents.map((a) => a.replace(/\.md$/, '')), ...NOT_SKILLS]);
const tokenFiles = [...walk('.claude/skills'), ...walk('.claude/agents'), ...walk('docs/harness'), '.claude/HARNESS.md']
  .filter((f) => f.endsWith('.md') && !fwd(f).startsWith('docs/harness/reviews/'));
const stray = new Set();
for (const f of tokenFiles) {
  for (const m of rd(f).matchAll(/(?<![\w./-])(ags-[a-z][a-z-]*)/g)) if (!known.has(m[1]) && !m[1].endsWith('-')) stray.add(`${m[1]} (in ${fwd(f)})`);
}
(stray.size ? fail : pass)(stray.size ? `unknown ags-* names: ${[...stray].join(', ')}` : 'all ags-* names resolve to a skill or agent');

// ---- settings wiring and hooks
let settings = null;
try { settings = JSON.parse(rd('.claude', 'settings.json')); pass('.claude/settings.json is valid JSON'); } catch (e) { fail('.claude/settings.json missing or invalid: ' + e.message); }
const wired = new Set(); const flat = [];
if (settings && settings.hooks) {
  for (const [ev, groups] of Object.entries(settings.hooks)) {
    if (!EVENTS.includes(ev)) fail(`settings.json: unknown hook event ${ev}`);
    for (const g of groups) for (const h of g.hooks || []) {
      const m = /\.claude\/hooks\/([\w-]+\.js)/.exec(h.command || '');
      if (m) { wired.add(m[1]); flat.push({ event: ev, matcher: g.matcher || '', script: m[1], onFailure: h.onFailure }); }
    }
  }
  const covers = (event, script, tools) => {
    const e = flat.find((x) => x.event === event && x.script === script);
    return !!e && tools.every((t) => new RegExp('^(' + e.matcher + ')$').test(t));
  };
  const wiring = [
    ['guard-protected-files.js guards Edit, Write, MultiEdit', covers('PreToolUse', 'guard-protected-files.js', ['Edit', 'Write', 'MultiEdit'])],
    ['guard-bash.js guards Bash AND PowerShell', covers('PreToolUse', 'guard-bash.js', ['Bash', 'PowerShell'])],
    ['check-test-output.js runs after success AND failure, Bash and PowerShell', covers('PostToolUse', 'check-test-output.js', ['Bash', 'PowerShell']) && covers('PostToolUseFailure', 'check-test-output.js', ['Bash', 'PowerShell'])],
    ['session-context.js runs at session start', covers('SessionStart', 'session-context.js', ['startup', 'resume', 'clear', 'compact'])],
    ['both guards fail closed (onFailure: block)', flat.filter((x) => x.event === 'PreToolUse').every((x) => x.onFailure === 'block')],
    ['permissions: git tag denied and git push asks', !!(settings.permissions && (settings.permissions.deny || []).some((r) => /git tag/.test(r)) && (settings.permissions.ask || []).some((r) => /git push/.test(r)))],
  ];
  for (const [msg, ok] of wiring) (ok ? pass : fail)(`wiring: ${msg}`);
}
const hookFiles = ls('.claude/hooks').filter((f) => f.endsWith('.js'));
const hookTests = exists('.claude', 'hooks', 'tests', 'hooks.test.js') ? rd('.claude', 'hooks', 'tests', 'hooks.test.js') : '';
for (const h of hookFiles) {
  const problems = [];
  if (!wired.has(h)) problems.push('not wired in settings.json');
  if (!doc('hooks').includes('`' + h + '`')) problems.push('not documented in docs/harness/hooks.md');
  if (!hookTests.includes(h)) problems.push('no test mentions it in hooks/tests/hooks.test.js');
  (problems.length ? fail : pass)(`hook ${h}${problems.length ? ': ' + problems.join('; ') : ''}`);
}
for (const w of wired) if (!hookFiles.includes(w)) fail(`settings.json wires ${w} but the file does not exist`);

// ---- templates
for (const t of TEMPLATES) (exists('.delivery', 'templates', t) ? pass : fail)(`.delivery/templates/${t} ${exists('.delivery', 'templates', t) ? 'present' : 'MISSING'}`);

// ---- change folders (status valid, locked entries real, closed changes complete)
const FILES_CLOSED = { trivial: ['handoff.md', 'verify-report.md'], small: ['handoff.md', 'verify-report.md', 'review-final.md'], standard: ['handoff.md', 'verify-report.md', 'qa-results.md', 'review-final.md'], risky: ['handoff.md', 'verify-report.md', 'qa-results.md', 'review-final.md'] };
const changeProblems = [];
const allFiles = walk('tests').map((f) => fwd(f).toLowerCase());
for (const id of ls('.delivery/changes').filter((n) => /^CHG-\d+$/.test(n))) {
  const dir = path.join('.delivery', 'changes', id);
  let fm = null;
  try { fm = C.frontMatter(rd(dir, 'status.md')); } catch { changeProblems.push(`${id}: status.md missing`); continue; }
  const legal = C.STAGES.includes(fm.stage) || ['parked', 'cancelled'].includes(fm.stage);
  if (!legal) changeProblems.push(`${id}: stage "${fm.stage}" is not legal`);
  if (!/^\d{4}-\d{2}-\d{2}/.test(fm.updated || '')) changeProblems.push(`${id}: "updated" is not a date`);
  // a refactor must report size, reuse search and coverage in every slice report (ags-build, ags-code-craft rule 9)
  if (fm.kind === 'refactor' && C.STAGES.indexOf(fm.stage) >= C.STAGES.indexOf('built')) {
    for (const f of ls(dir).filter((n) => /^slice-.*-report\.md$/.test(n))) {
      const t = rd(dir, f);
      // the label cell must exist AND the value cell next to it must not be empty (the template itself has empty ones)
      for (const need of ['Lines before', 'Reuse search', 'Coverage']) if (!new RegExp(`\\|[^|\\n]*${need}[^|\\n]*\\|\\s*\\S[^|\\n]*\\|`).test(t)) changeProblems.push(`${id}: ${f} has no filled "${need}" row (refactor slice reports must show size, reuse search and coverage)`);
    }
  }
  if (fm.stage === 'closed') for (const f of FILES_CLOSED[fm.effort] || FILES_CLOSED.standard) if (!exists(dir, f)) changeProblems.push(`${id}: closed but ${f} is missing`);
  for (const e of C.lockedEntries({ dir: path.join(root, dir) })) {
    if (!allFiles.some((f) => e.re.test(f))) changeProblems.push(`${id}: locked-tests entry "${e.raw}" matches no test file`);
  }
}
(changeProblems.length ? fail : pass)(changeProblems.length ? `change folders: ${changeProblems.join('; ')}` : `change folders valid (${ls('.delivery/changes').filter((n) => /^CHG-\d+$/.test(n)).length})`);

// ---- markdown links inside docs/harness resolve
const brokenLinks = [];
for (const f of walk('docs/harness').filter((x) => x.endsWith('.md'))) {
  for (const m of rd(f).matchAll(/\]\((?!https?:|#|mailto:)([^)\s#]+)(#[^)]*)?\)/g)) {
    if (!fs.existsSync(path.resolve(root, path.dirname(f), m[1]))) brokenLinks.push(`${fwd(f)} -> ${m[1]}`);
  }
}
(brokenLinks.length ? fail : pass)(brokenLinks.length ? `broken links: ${brokenLinks.join('; ')}` : 'markdown links in docs/harness resolve');

// ---- secrets
const SECRET = [/(api[_-]?key|secret|passwd|password|token)\s*[:=]\s*['"][^'"\s]{8,}['"]/i, /AKIA[0-9A-Z]{16}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bsk-[A-Za-z0-9]{20,}/, /\bghp_[A-Za-z0-9]{20,}/];
const hits = [];
for (const f of [...walk('.claude').filter((x) => !fwd(x).includes('/.me/') && !x.endsWith('settings.local.json')), ...walk('.delivery'), ...walk('docs/harness')]) {
  if (!/\.(md|js|json|txt|html|css)$/.test(f)) continue;
  const text = rd(f);
  for (const re of SECRET) if (re.test(text)) hits.push(`${fwd(f)} matches ${re}`);
}
(hits.length ? fail : pass)(hits.length ? `possible secrets: ${hits.join('; ')}` : 'no secret-like strings in .claude, .delivery, docs/harness');

// ---- the maintenance marker must never be committed
try {
  const tracked = execFileSync('git', ['ls-files', '.delivery/MAINTENANCE'], { cwd: root, encoding: 'utf8' }).trim();
  (tracked ? fail : pass)(tracked ? '.delivery/MAINTENANCE is tracked by git (it is a local marker: remove it from git)' : 'maintenance marker is not committed');
} catch { pass('maintenance marker check skipped (git not available)'); }
if (exists('.delivery', 'MAINTENANCE')) { try { if (rd('.delivery', 'MAINTENANCE').split(/\r?\n/)[0].trim() === C.localDate()) pass('note: harness maintenance marker is ON today (delete .delivery/MAINTENANCE when the work is done)'); } catch { /* ignore */ } }

// ---- frozen migrations: working files and the release commit in git
try {
  const { problems, notes } = freeze.check();
  notes.forEach((n) => pass('note: ' + n));
  (problems.length ? fail : pass)(problems.length ? 'frozen migrations changed: ' + problems.join('; ') : 'frozen migrations unchanged (db.js v1-v7 + safeAddColumn, shipped helper files, release commit)');
} catch (e) { fail('frozen manifest check failed: ' + e.message); }

// ---- report
const bad = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? 'ok   ' : 'FAIL '} ${r.msg}`);
console.log(`\n${results.length - bad.length} ok, ${bad.length} failed`);
process.exit(bad.length ? 1 : 0);
