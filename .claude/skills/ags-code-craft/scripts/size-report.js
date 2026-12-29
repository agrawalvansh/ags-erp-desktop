#!/usr/bin/env node
// Size report for the minimal-code rules (ags-code-craft). Read-only: it only runs `git ls-files` / `git show` / `git diff`.
//   node .claude/skills/ags-code-craft/scripts/size-report.js            top files, files over the budget, customer/supplier twins
//   node .claude/skills/ags-code-craft/scripts/size-report.js --vs HEAD~3  also the non-blank line change per file against a git ref
// "Lines" are NON-BLANK lines. The budget (600) and the twin similarity are this project's judgement, not a standard.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

process.chdir(execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()); // paths below are repo-relative whatever the current folder is
const BUDGET = 600; // a file over this needs a split note in the design (ags-code-craft)
const SOURCE = /\.(jsx?|cjs|mjs|css)$/;
const args = process.argv.slice(2);
const vsIdx = args.indexOf('--vs');
const vsRef = vsIdx >= 0 ? args[vsIdx + 1] : null;
if (vsIdx >= 0 && !vsRef) { console.error('--vs needs a git ref, for example --vs HEAD~3'); process.exit(2); }

function git(...a) {
  try { return execFileSync('git', a, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); } catch (err) {
    console.error(`git ${a.join(' ')} failed: ${String(err.stderr || err.message).trim()}`);
    process.exit(1);
  }
}
const nonBlank = (text) => text.split(/\r?\n/).filter((l) => l.trim() !== '');
const isApp = (f) => SOURCE.test(f) && !/^(tests|docs|node_modules|dist|\.claude|\.delivery)\//.test(f);

const files = git('ls-files').split('\n').filter(Boolean).filter(isApp).filter((f) => fs.existsSync(f));
const lines = new Map(files.map((f) => [f, nonBlank(fs.readFileSync(f, 'utf8'))]));
const total = [...lines.values()].reduce((n, l) => n + l.length, 0);

console.log(`Application source files: ${files.length}, non-blank lines: ${total}`);
console.log('\nLargest files:');
[...lines].sort((a, b) => b[1].length - a[1].length).slice(0, 15).forEach(([f, l]) => console.log(`  ${String(l.length).padStart(6)}  ${f}`));
const over = [...lines].filter(([, l]) => l.length > BUDGET);
console.log(`\nFiles over ${BUDGET} lines (need a split note in the design): ${over.length}`);
over.forEach(([f, l]) => console.log(`  ${String(l.length).padStart(6)}  ${f}`));

// customer / supplier twins: same folder, same name once Customer|Buyer|Supplier is blanked out
const groups = new Map();
for (const f of files) {
  const stem = path.basename(f).replace(/Customer|Buyer|Supplier/g, '*');
  if (stem === path.basename(f)) continue;
  const key = path.join(path.dirname(f), stem);
  groups.set(key, [...(groups.get(key) || []), f]);
}
console.log('\nCustomer / supplier twins (share of identical trimmed lines, a rough signal only):');
let any = false;
for (const members of groups.values()) {
  for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) {
    const a = new Set(lines.get(members[i]).map((l) => l.trim()));
    const b = new Set(lines.get(members[j]).map((l) => l.trim()));
    const shared = [...a].filter((l) => b.has(l)).length;
    const pct = Math.round((100 * shared) / Math.max(a.size, b.size, 1));
    console.log(`  ${String(pct).padStart(3)}%  ${members[i]} (${lines.get(members[i]).length})  <->  ${members[j]} (${lines.get(members[j]).length})`);
    any = true;
  }
}
if (!any) console.log('  none found');

if (vsRef) {
  console.log(`\nChange against ${vsRef} (non-blank lines, changed application files only):`);
  console.log(git('diff', '--shortstat', vsRef).trim() || '  no changes');
  let before = 0; let after = 0;
  // --name-status -M pairs a renamed file with its old path, so a rename is not counted as 0 lines before
  for (const row of git('diff', '--name-status', '-M', vsRef).split('\n').filter(Boolean)) {
    const parts = row.split('\t');
    const f = parts[parts.length - 1];
    const oldPath = parts[0].startsWith('R') ? parts[1] : f;
    if (!isApp(f) && !isApp(oldPath)) continue;
    let old = 0;
    try { old = nonBlank(execFileSync('git', ['show', `${vsRef}:${oldPath}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 })).length; } catch { old = 0; } // new file
    const now = fs.existsSync(f) ? nonBlank(fs.readFileSync(f, 'utf8')).length : 0;
    before += old; after += now;
    console.log(`  ${String(old).padStart(6)} -> ${String(now).padStart(6)}  ${f}`);
  }
  console.log(`  total ${before} -> ${after} (${after - before >= 0 ? '+' : ''}${after - before})`);
}
