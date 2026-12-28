'use strict';
// Tests for every harness hook: one pass case and one block/note case per rule.   npm run test:harness
// Each test builds a throw-away project folder, pipes a tool call (JSON) into the hook the way Claude Code does, and checks
// the exit code (2 = blocked) and the text. Nothing outside the temp folder is touched.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const HOOKS = path.join(__dirname, '..');
const REAL_ROOT = path.join(HOOKS, '..', '..');
const REAL_DB = fs.readFileSync(path.join(REAL_ROOT, 'db.js'), 'utf8');
const C = require('../lib/common');

function project({ stage, locked = [], harness = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-hook-'));
  fs.mkdirSync(path.join(root, '.claude'), { recursive: true });
  if (harness) fs.writeFileSync(path.join(root, '.claude', 'HARNESS.md'), '# AGS harness\n\n**Version:** 9.9.9\n');
  fs.writeFileSync(path.join(root, 'db.js'), REAL_DB);
  fs.mkdirSync(path.join(root, 'shared'), { recursive: true });
  fs.writeFileSync(path.join(root, 'shared', 'invoiceItemsAdhoc.js'), fs.readFileSync(path.join(REAL_ROOT, 'shared', 'invoiceItemsAdhoc.js')));
  if (stage) {
    const dir = path.join(root, '.delivery', 'changes', 'CHG-001');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'status.md'),
      `---\nid: CHG-001\ntitle: Test change\neffort: standard\nstage: ${stage}\nwaiting_for: none\nnext_action: "invoke ags-build for S1"\nupdated: 2026-12-28\n---\n`);
    if (locked.length) fs.writeFileSync(path.join(dir, 'locked-tests.txt'), '# baseline\n' + locked.join('\n') + '\n');
  }
  return root;
}

function hook(script, input, root) {
  const r = spawnSync(process.execPath, [path.join(HOOKS, script)], {
    input: JSON.stringify(input), encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const edit = (file, extra = {}) => ({ tool_name: 'Edit', tool_input: { file_path: file, old_string: 'a', new_string: 'b' }, ...extra });
const write = (file, content = 'x', extra = {}) => ({ tool_name: 'Write', tool_input: { file_path: file, content }, ...extra });
const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const GUARD = 'guard-protected-files.js';

// ---------------------------------------------------------------- lib
test('lib: frontMatter reads key/value lines and ignores the body', () => {
  const fm = C.frontMatter('---\nid: CHG-001\nnext_action: "do it"\n---\nbody: not me\n');
  assert.deepEqual(fm, { id: 'CHG-001', next_action: 'do it' });
});

test('lib: openChange picks the open change and ignores closed ones', () => {
  const root = project({ stage: 'building' });
  assert.equal(C.openChange(root).id, 'CHG-001');
  const closed = project({ stage: 'closed' });
  assert.equal(C.openChange(closed), null);
  assert.equal(C.openChange(project()), null);
});

test('lib: the frozen region ignores an appended migration but sees an edit inside v7', () => {
  const t = REAL_DB.replace(/\r\n/g, '\n');
  const region = C.frozenRegion(t, 7);
  const appended = t.replace('\n];\n', '\n  {\n    version: 8,\n    description: "x",\n    up: () => {}\n  },\n];\n');
  assert.notEqual(appended, t);
  assert.equal(C.frozenRegion(appended, 7), region);
  assert.notEqual(C.frozenRegion(t.replace("'customer_name'", "'customer_NAME'"), 7), region);
});

test('lib: the committed manifest matches the real db.js and the shipped helper file', () => {
  const m = JSON.parse(fs.readFileSync(C.FROZEN_FILE, 'utf8'));
  assert.equal(C.sha256(C.frozenRegion(REAL_DB, m.maxVersion)), m.dbRegionSha256);
  for (const [f, h] of Object.entries(m.files)) assert.equal(C.sha256(fs.readFileSync(path.join(REAL_ROOT, f), 'utf8')), h, f);
});

// ---------------------------------------------------------------- guard-protected-files
test('guard: a database file is never written (docs/erp-PROD.db, live AppData folder)', () => {
  const root = project({ stage: 'building' });
  for (const f of ['docs/erp-PROD.db', 'docs/erp.db', 'C:\\Users\\x\\AppData\\Roaming\\ags-erp\\erp.db', 'tests/tmp/x.sqlite']) {
    const r = hook(GUARD, write(path.join(root, f)), root);
    assert.equal(r.code, 2, f);
    assert.match(r.err, /database file/);
  }
});

test('guard: code is blocked with no open change, and outside the building stage', () => {
  const none = project();
  let r = hook(GUARD, edit(path.join(none, 'src', 'App.jsx')), none);
  assert.equal(r.code, 2); assert.match(r.err, /no change is open/);
  for (const stage of ['intake', 'analyzed', 'designed', 'test-planned', 'design-reviewed', 'built', 'verified']) {
    const root = project({ stage });
    r = hook(GUARD, edit(path.join(root, 'ipcHandlers.js')), root);
    assert.equal(r.code, 2, stage); assert.match(r.err, /may be edited only in stage: building/);
  }
});

test('guard: code is allowed in the building stage; docs, .claude and .delivery are never guarded', () => {
  const root = project({ stage: 'building' });
  assert.equal(hook(GUARD, edit(path.join(root, 'src', 'App.jsx')), root).code, 0);
  assert.equal(hook(GUARD, edit(path.join(root, 'shared', 'ledgerAmount.js')), root).code, 0);
  const none = project();
  for (const f of ['docs/TRACKER.md', '.claude/skills/x/SKILL.md', '.delivery/changes/CHG-001/spec.md', 'README.md', 'scripts/check-harness.js']) {
    assert.equal(hook(GUARD, write(path.join(none, f)), none).code, 0, f);
  }
});

test('guard: tests are editable in test-planned / building / verified only; never with no change', () => {
  for (const stage of ['test-planned', 'building', 'verified']) {
    const root = project({ stage });
    assert.equal(hook(GUARD, write(path.join(root, 'tests', 'unit', 'a.test.js')), root).code, 0, stage);
  }
  for (const stage of ['analyzed', 'designed', 'built', 'final-reviewed']) {
    const root = project({ stage });
    assert.equal(hook(GUARD, write(path.join(root, 'tests', 'unit', 'a.test.js')), root).code, 2, stage);
  }
  const none = project();
  assert.equal(hook(GUARD, write(path.join(none, 'tests', 'unit', 'a.test.js')), none).code, 2);
});

test('guard: a locked baseline test is read-only after the test plan stage, still editable inside it', () => {
  const locked = ['tests/unit/invoiceTotals.test.js'];
  const building = project({ stage: 'building', locked });
  let r = hook(GUARD, edit(path.join(building, 'tests', 'unit', 'invoiceTotals.test.js')), building);
  assert.equal(r.code, 2); assert.match(r.err, /locked baseline test/);
  assert.equal(hook(GUARD, edit(path.join(building, 'tests', 'unit', 'other.test.js')), building).code, 0, 'an unlisted test stays editable');
  const planning = project({ stage: 'test-planned', locked });
  assert.equal(hook(GUARD, edit(path.join(planning, 'tests', 'unit', 'invoiceTotals.test.js')), planning).code, 0);
});

test('guard: the reviewer agent may write only its own review files', () => {
  const root = project({ stage: 'building' });
  const rev = { agent_type: 'ags-reviewer' };
  assert.equal(hook(GUARD, write(path.join(root, '.delivery/changes/CHG-001/review-design.md'), 'x', rev), root).code, 0);
  assert.equal(hook(GUARD, write(path.join(root, '.delivery/changes/CHG-001/ac-trace.md'), 'x', rev), root).code, 0);
  for (const f of ['src/App.jsx', 'docs/TRACKER.md', '.delivery/changes/CHG-001/spec.md']) {
    const r = hook(GUARD, write(path.join(root, f), 'x', rev), root);
    assert.equal(r.code, 2, f); assert.match(r.err, /reviewer is read-only/);
  }
});

test('guard: editing a shipped migration inside db.js is refused even while building', () => {
  const root = project({ stage: 'building' });
  const inside = { tool_name: 'Edit', tool_input: { file_path: path.join(root, 'db.js'), old_string: "'customer_name'", new_string: "'customer_NAME'" } };
  const r = hook(GUARD, inside, root);
  assert.equal(r.code, 2); assert.match(r.err, /shipped \(frozen\)/);
  const whole = hook(GUARD, write(path.join(root, 'db.js'), REAL_DB.replace("'customer_name'", "'customer_NAME'")), root);
  assert.equal(whole.code, 2);
});

test('guard: appending the next migration after the frozen ones is allowed while building', () => {
  const root = project({ stage: 'building' });
  const append = {
    tool_name: 'Edit',
    tool_input: { file_path: path.join(root, 'db.js'), old_string: '\n  },\n];', new_string: '\n  },\n  {\n    version: 8,\n    description: "next",\n    up: () => {}\n  },\n];' },
  };
  const r = hook(GUARD, append, root);
  assert.equal(r.code, 0, r.err);
});

test('guard: a db.js edit that cannot be checked fails closed; a shipped helper file is untouchable', () => {
  const root = project({ stage: 'building' });
  const missing = { tool_name: 'Edit', tool_input: { file_path: path.join(root, 'db.js'), old_string: 'THIS TEXT IS NOT IN THE FILE', new_string: 'x' } };
  assert.equal(hook(GUARD, missing, root).code, 2);
  const r = hook(GUARD, edit(path.join(root, 'shared', 'invoiceItemsAdhoc.js')), root);
  assert.equal(r.code, 2); assert.match(r.err, /shipped/);
});

test('guard: a path outside the repository is not guarded', () => {
  const root = project();
  assert.equal(hook(GUARD, write(path.join(os.tmpdir(), 'anything.txt')), root).code, 0);
});

// ---------------------------------------------------------------- guard-bash
const BASH = 'guard-bash.js';
test('bash: git tag is blocked, listing tags is fine', () => {
  const root = project();
  assert.equal(hook(BASH, bash('git tag v2.9.0'), root).code, 2);
  assert.equal(hook(BASH, bash('git tag -a v1 -m x'), root).code, 2);
  const list = hook(BASH, bash('git tag -l'), root);
  assert.equal(list.code, 0); assert.equal(list.out, '');
});

test('bash: git push asks the owner; force push and remote delete are blocked', () => {
  const root = project();
  const push = hook(BASH, bash('git push origin main'), root);
  assert.equal(push.code, 0);
  assert.equal(JSON.parse(push.out).hookSpecificOutput.permissionDecision, 'ask');
  assert.equal(hook(BASH, bash('git push --force origin main'), root).code, 2);
  assert.equal(hook(BASH, bash('git push origin --delete feat/x'), root).code, 2);
});

test('bash: the live app folder is blocked, the PROD copy asks unless it is only copied or rehearsed', () => {
  const root = project();
  assert.equal(hook(BASH, bash('cp ~/AppData/Roaming/ags-erp/erp.db /tmp/x'), root).code, 2);
  assert.equal(hook(BASH, bash('sqlite3 "%APPDATA%\\ags-erp\\erp.db" ".tables"'), root).code, 2);
  const w = hook(BASH, bash('sqlite3 docs/erp-PROD.db "delete from invoices"'), root);
  assert.equal(JSON.parse(w.out).hookSpecificOutput.permissionDecision, 'ask');
  for (const ok of ['cp docs/erp-PROD.db /tmp/copy.db', 'ls -l docs/erp-PROD.db', 'COMPARE_DB=docs/erp-PROD.db npm run report:prod-readiness']) {
    const r = hook(BASH, bash(ok), root);
    assert.equal(r.code, 0, ok); assert.equal(r.out, '', ok);
  }
});

test('bash: destructive git asks; ordinary commands pass silently', () => {
  const root = project();
  for (const c of ['git reset --hard HEAD~1', 'git clean -fd', 'git branch -D old', 'git checkout -- .', 'git stash drop']) {
    assert.equal(JSON.parse(hook(BASH, bash(c), root).out).hookSpecificOutput.permissionDecision, 'ask', c);
  }
  for (const c of ['npm test', 'git status', 'git diff --stat', 'git commit -m "x"', 'node --version']) {
    const r = hook(BASH, bash(c), root);
    assert.equal(r.code, 0, c); assert.equal(r.out, '', c);
  }
});

// ---------------------------------------------------------------- check-test-output
const POST = 'check-test-output.js';
const post = (command, stdout, extra = {}) => ({ tool_name: 'Bash', tool_input: { command }, tool_response: { stdout, stderr: '', ...extra } });
test('post: a failing test run adds a reminder that it is not done and tests must not be edited to pass', () => {
  const root = project();
  for (const out of ['ℹ tests 10\nℹ pass 8\nℹ fail 2', '✖ FAILED: AssertionError: x', 'npm ERR! code ELIFECYCLE']) {
    const r = hook(POST, post('npm test', out), root);
    assert.equal(r.code, 0);
    assert.match(JSON.parse(r.out).hookSpecificOutput.additionalContext, /FAILURE/);
  }
  const byExit = hook(POST, post('npm run lint', 'something', { exit_code: 1 }), root);
  assert.match(JSON.parse(byExit.out).hookSpecificOutput.additionalContext, /FAILURE/);
});

test('post: a green run and unrelated commands add nothing; zero tests ran is flagged', () => {
  const root = project();
  assert.equal(hook(POST, post('npm test', 'ℹ tests 204\nℹ pass 204\nℹ fail 0'), root).out, '');
  assert.equal(hook(POST, post('git status', 'ℹ fail 5'), root).out, '');
  const none = hook(POST, post('node --test tests/unit', 'ℹ tests 0\nℹ pass 0\nℹ fail 0'), root);
  assert.match(JSON.parse(none.out).hookSpecificOutput.additionalContext, /0 tests/);
});

// ---------------------------------------------------------------- session-context
const SESSION = 'session-context.js';
test('session: silent without a harness, tells "no change is open" without one, shows the open change otherwise', () => {
  const bare = project({ harness: false });
  assert.equal(hook(SESSION, { hook_event_name: 'SessionStart', source: 'startup' }, bare).out, '');
  const idle = project();
  const none = hook(SESSION, { source: 'startup' }, idle);
  assert.match(none.out, /AGS harness 9\.9\.9/); assert.match(none.out, /No change is open/);
  const open = project({ stage: 'building' });
  const r = hook(SESSION, { source: 'resume' }, open);
  assert.match(r.out, /CHG-001: Test change/); assert.match(r.out, /Stage: building/); assert.match(r.out, /invoke ags-build for S1/);
  const closed = project({ stage: 'closed' });
  assert.match(hook(SESSION, { source: 'clear' }, closed).out, /No change is open/);
});
