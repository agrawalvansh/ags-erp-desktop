#!/usr/bin/env node
'use strict';
// Structure check for the AGS harness.   npm run harness:check     (exit 1 when anything is wrong)
// Checks: version/changelog, agents (front matter, documented), skills (front matter, < 500 lines, documented, references resolve),
// hooks (wired in settings.json, documented, tested), templates, the guide files in docs/harness, secrets, frozen migrations.
// It is the reason the guide cannot drift from the files: a skill, agent or hook without a doc entry fails here.
const fs = require('fs');
const path = require('path');
const { frontMatter } = require('../.claude/hooks/lib/common');
const freeze = require('../.claude/hooks/lib/freeze');

const root = path.join(__dirname, '..');
const rd = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const exists = (...p) => fs.existsSync(path.join(root, ...p));
const results = [];
const fail = (msg) => results.push({ ok: false, msg });
const pass = (msg) => results.push({ ok: true, msg });
const ls = (dir) => { try { return fs.readdirSync(path.join(root, dir)); } catch (e) { return []; } };
const walk = (dir) => {
  const out = [];
  for (const n of ls(dir)) {
    const rel = path.join(dir, n);
    if (fs.statSync(path.join(root, rel)).isDirectory()) out.push(...walk(rel)); else out.push(rel);
  }
  return out;
};

const DOCS = ['README', 'process', 'roles-and-agents', 'skills', 'hooks', 'rules', 'files-and-folders', 'how-to-use', 'research', 'changelog'];
const TEMPLATES = ['request.md', 'status.md', 'spec.md', 'design.md', 'test-plan.md', 'slice-report.md', 'verify-report.md', 'qa-results.md',
  'review.md', 'feedback.md', 'decisions.md', 'defects.md', 'handoff.md', 'adr.md', 'locked-tests.txt'];
const MODELS = /^(sonnet|opus|haiku|fable|inherit|claude-[\w.-]+)$/;
const EVENTS = ['SessionStart', 'PreToolUse', 'PostToolUse', 'Stop', 'SubagentStop', 'UserPromptSubmit', 'PreCompact', 'SessionEnd'];

// ---- docs exist
for (const d of DOCS) (exists('docs', 'harness', d + '.md') ? pass : fail)(`docs/harness/${d}.md ${exists('docs', 'harness', d + '.md') ? 'present' : 'MISSING'}`);
const doc = (n) => (exists('docs', 'harness', n + '.md') ? rd('docs', 'harness', n + '.md') : '');

// ---- version + changelog
let version = null;
try { version = /^\*\*Version:\*\*\s*(\S+)/m.exec(rd('.claude', 'HARNESS.md'))[1]; pass(`HARNESS.md version ${version}`); } catch (e) { fail('.claude/HARNESS.md missing or has no "**Version:** x.y.z" line'); }
if (version) (doc('changelog').includes('## ' + version) ? pass : fail)(`docs/harness/changelog.md has a "## ${version}" entry`);

// ---- agents
const agents = ls('.claude/agents').filter((f) => f.endsWith('.md'));
if (!agents.length) fail('no agent files in .claude/agents');
for (const f of agents) {
  const name = f.replace(/\.md$/, '');
  const fm = frontMatter(rd('.claude', 'agents', f));
  const problems = [];
  if (fm.name !== name) problems.push(`name "${fm.name}" must equal the file name`);
  if (!fm.description || fm.description.length < 40) problems.push('description too short');
  if (!fm.tools) problems.push('tools missing (an agent should list its tools explicitly)');
  if (!MODELS.test(fm.model || '')) problems.push(`model "${fm.model}" not recognised`);
  if (!doc('roles-and-agents').includes('`' + name + '`')) problems.push('not documented in docs/harness/roles-and-agents.md');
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
  const fm = frontMatter(text);
  if (fm.name !== s) problems.push(`name "${fm.name}" must equal the folder name`);
  if (!fm.description || fm.description.length < 40) problems.push('description too short');
  const lines = text.split(/\r?\n/).length;
  if (lines >= 500) problems.push(`${lines} lines (limit 500)`);
  if (!doc('skills').includes('`' + s + '`')) problems.push('not documented in docs/harness/skills.md');
  (problems.length ? fail : pass)(`skill ${s} (${lines} lines)${problems.length ? ': ' + problems.join('; ') : ''}`);
}
// every ags-* token in skills and docs must be a real skill / agent (catches typos)
const known = new Set([...skillNames, ...agents.map((a) => a.replace(/\.md$/, '')), 'ags-mutation']);
const tokenFiles = [...walk('.claude/skills'), ...walk('.claude/agents'), ...walk('docs/harness'), '.claude/HARNESS.md'].filter((f) => f.endsWith('.md'));
const stray = new Set();
for (const f of tokenFiles) {
  for (const m of rd(f).matchAll(/(?<![\w./-])(ags-[a-z][a-z-]*)/g)) if (!known.has(m[1]) && !m[1].endsWith('-')) stray.add(`${m[1]} (in ${f.replace(/\\/g, '/')})`);
}
(stray.size ? fail : pass)(stray.size ? `unknown ags-* names: ${[...stray].join(', ')}` : 'all ags-* names resolve to a skill or agent');

// ---- hooks
let settings = null;
try { settings = JSON.parse(rd('.claude', 'settings.json')); pass('.claude/settings.json is valid JSON'); } catch (e) { fail('.claude/settings.json missing or invalid: ' + e.message); }
const wired = new Set();
if (settings && settings.hooks) {
  for (const [ev, groups] of Object.entries(settings.hooks)) {
    if (!EVENTS.includes(ev)) fail(`settings.json: unknown hook event ${ev}`);
    for (const g of groups) for (const h of g.hooks || []) {
      const m = /\.claude\/hooks\/([\w-]+\.js)/.exec(h.command || '');
      if (m) wired.add(m[1]);
    }
  }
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

// ---- markdown links inside docs/harness resolve
const brokenLinks = [];
for (const f of walk('docs/harness').filter((x) => x.endsWith('.md'))) {
  for (const m of rd(f).matchAll(/\]\((?!https?:|#|mailto:)([^)\s#]+)(#[^)]*)?\)/g)) {
    if (!fs.existsSync(path.resolve(root, path.dirname(f), m[1]))) brokenLinks.push(`${f.replace(/\\/g, '/')} -> ${m[1]}`);
  }
}
(brokenLinks.length ? fail : pass)(brokenLinks.length ? `broken links: ${brokenLinks.join('; ')}` : 'markdown links in docs/harness resolve');

// ---- secrets
const SECRET = [/(api[_-]?key|secret|passwd|password|token)\s*[:=]\s*['"][^'"\s]{8,}['"]/i, /AKIA[0-9A-Z]{16}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bsk-[A-Za-z0-9]{20,}/, /\bghp_[A-Za-z0-9]{20,}/];
const hits = [];
for (const f of [...walk('.claude').filter((x) => !x.includes(`${path.sep}.me${path.sep}`) && !x.endsWith('settings.local.json')), ...walk('.delivery'), ...walk('docs/harness')]) {
  if (!/\.(md|js|json|txt|html|css)$/.test(f)) continue;
  const text = rd(f);
  for (const re of SECRET) if (re.test(text)) hits.push(`${f.replace(/\\/g, '/')} matches ${re}`);
}
(hits.length ? fail : pass)(hits.length ? `possible secrets: ${hits.join('; ')}` : 'no secret-like strings in .claude, .delivery, docs/harness');

// ---- frozen migrations
try {
  const problems = freeze.check();
  (problems.length ? fail : pass)(problems.length ? 'frozen migrations changed: ' + problems.join('; ') : 'frozen migrations unchanged (db.js v1-v7, shipped helper files)');
} catch (e) { fail('frozen manifest check failed: ' + e.message); }

// ---- report
const bad = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? 'ok   ' : 'FAIL '} ${r.msg}`);
console.log(`\n${results.length - bad.length} ok, ${bad.length} failed`);
process.exit(bad.length ? 1 : 0);
