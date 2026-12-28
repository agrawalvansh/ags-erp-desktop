#!/usr/bin/env node
'use strict';
// PreToolUse hook for Edit | Write | MultiEdit.  Blocks (exit 2, reason on stderr) or asks the owner (JSON "ask") before a file
// change that breaks a harness rule. Paths are matched case-insensitively (NTFS) after stripping \\?\ and worktree prefixes.
//   1. database files (.db / .sqlite) and anything inside the live AppData folder of the app          -> deny
//   2. the reviewer agent writing anything but its own review files                                   -> deny
//   3. shipped (frozen) migrations: db.js is simulated; if the frozen text or safeAddColumn changes   -> deny
//   4. the harness's own files (.claude/hooks, agents, ags-* skills, settings.json) and the maintenance marker: ask the owner,
//      unless the dated maintenance marker is on; frozen.json is never written by a tool (freeze.js write, which asks) -> ask / deny
//   5. status.md of a change: legal stages only, a new one starts at intake, no skipping review #1, clearing an owner gate or
//      changing effort/kind after G1 or moving back past the test lock asks the owner                          -> deny / ask
//   6. locked-tests.txt: written only while the tester works (stages designed, test-planned)          -> deny
//   7. application code: only in stage building, with no owner gate pending and the approval recorded -> deny
//   8. tests: only in stages designed, test-planned, building, verified; locked baseline tests are read-only from design-reviewed on
// Never guarded: docs/, .claude/CLAUDE.md, .delivery/ (except 4, 5, 6), README, scripts/check-harness.js, anything outside the repo.
// Honest limit: this stops accidents and a forgetful agent. The agent writes status.md and decisions.md itself, so the gates are a
// speed bump plus an owner prompt, not a security boundary; `npm run harness:check` and the reviewers are the backstops.
const fs = require('fs');
const path = require('path');
const C = require('./lib/common');

const CODE = [
  /^src\//, /^shared\//, /^ipchandlers\.js$/, /^db\.js$/, /^main\.cjs$/, /^preload\.js$/, /^index\.html$/,
  /^package(-lock)?\.json$/, /^vite\.config\.\w+$/, /^eslint[\w.]*\.(m?js|cjs)$/, /^icons\//,
  /^scripts\/(?!check-harness\.js$)/, /^backend\//,
];
const TESTS = [/^tests\//];
const CODE_STAGES = ['building'];
const TEST_STAGES = ['designed', 'test-planned', 'building', 'verified'];
const LOCK_STAGES = ['design-reviewed', 'building', 'built', 'verified', 'qa-done', 'final-reviewed'];
const LOCKFILE_STAGES = ['designed', 'test-planned'];
const DB_FILE = /\.(db|db-wal|db-shm|sqlite3?|sqlite-wal)$/i;
const LIVE_DIR = /[\\/](AppData|\.config|Library[\\/]Application Support)[\\/]+(Roaming[\\/]+)?ags-erp([\\/]|$)/i;
const REVIEW_FILE = /^\.delivery\/changes\/chg-\d+\/(review-[\w.-]+|ac-trace)\.md$/;
const INFRA = /^\.claude\/(hooks\/|agents\/|skills\/ags-|settings(\.local)?\.json$)/;
const STATUS = /^\.delivery\/changes\/(chg-\d+)\/status\.md$/;
const LOCKFILE = /^\.delivery\/changes\/(chg-\d+)\/locked-tests\.txt$/;
const ISO = /^\d{4}-\d{2}-\d{2}/;
const LEGAL = `${C.STAGES.join(', ')}, parked, cancelled`;
const FULL_LANE = (fm) => ['standard', 'risky'].includes(fm.effort) && !['hotfix', 'refactor'].includes(fm.kind);

function checkStatus(root, rel, key, tool, ti) {
  const file = path.join(root, rel);
  let current = null;
  try { current = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'); } catch (e) { current = null; }
  const after = C.simulate(tool, ti, current === null ? '' : current);
  if (after === null) return; // the edit cannot apply anyway
  const nf = C.frontMatter(after);
  const of = current === null ? null : C.frontMatter(current);
  if (!nf.stage) C.deny('Blocked: status.md must keep a "stage:" line in its front matter.');
  if (!C.STAGES.includes(nf.stage) && !['parked', 'cancelled'].includes(nf.stage)) C.deny(`Blocked: "${nf.stage}" is not a legal stage. Legal stages: ${LEGAL}.`);
  if (!ISO.test(nf.updated || '')) C.deny('Blocked: status.md needs "updated: YYYY-MM-DD" (a real date) in its front matter.');
  if (!of) { // creating a change: it must start at intake
    if (nf.stage !== 'intake') C.deny(`Blocked: a new change starts at stage intake, not "${nf.stage}".`);
    return;
  }
  const io = C.STAGES.indexOf(of.stage); const inw = C.STAGES.indexOf(nf.stage);
  if (FULL_LANE(nf) && io >= 0 && io < C.STAGES.indexOf('design-reviewed') && inw > C.STAGES.indexOf('design-reviewed')) {
    C.deny(`Blocked: ${of.stage} -> ${nf.stage} skips independent review #1 (design-reviewed). A ${nf.effort} change goes through it before building.`);
  }
  if (inw >= 0 && io >= C.STAGES.indexOf('analyzed') && (nf.effort !== of.effort || nf.kind !== of.kind)) {
    C.ask(`This edit changes the effort or kind of the change after the analysis (${of.effort || '-'}/${of.kind || '-'} -> ${nf.effort || '-'}/${nf.kind || '-'}). That changes which approvals and reviews are needed. Allow only if you agreed to it.`);
  }
  if (io >= C.STAGES.indexOf('design-reviewed') && inw >= 0 && inw <= C.STAGES.indexOf('test-planned')) {
    C.ask(`This moves the change back to "${nf.stage}", which unlocks the baseline tests so the test plan can be fixed. Allow only if a finding really needs it (and decisions.md says why).`);
  }
  const waiting = (of.waiting_for || '').startsWith('owner-g');
  if (waiting && inw > io && nf.waiting_for === of.waiting_for) {
    C.deny(`Blocked: ${of.id || 'this change'} is waiting for the owner (${of.waiting_for}); the stage cannot move forward until the owner has answered.`);
  }
  if (waiting && nf.waiting_for !== of.waiting_for) {
    C.ask(`This edit clears "${of.waiting_for}" in status.md: it records that YOU approved that gate. Allow only if you gave that approval in your own words.`);
  }
}

function run() {
  const input = C.readInput();
  const tool = input.tool_name;
  if (!['Edit', 'Write', 'MultiEdit'].includes(tool)) return;
  const ti = input.tool_input || {};
  const file = String(ti.file_path || ti.path || '');
  if (!file) return;
  const root = C.projectRoot(input);

  // 1. database files
  if (DB_FILE.test(file) || LIVE_DIR.test(file)) {
    C.deny(`Blocked: ${file} is a database file. Harness rule: never write to the live app database or to docs/erp-PROD.db / docs/erp.db through a tool. Use a temporary copy created by the test helpers.`);
  }
  const rel = C.relPath(root, file);
  if (rel === null) return; // outside the repo: not ours to guard
  const key = rel.toLowerCase();

  // 2. reviewer agent: only its own files
  if (input.agent_type === 'ags-reviewer' && !REVIEW_FILE.test(key)) {
    C.deny(`Blocked: the reviewer is read-only on the project. It may write only .delivery/changes/CHG-nnn/review-*.md or ac-trace.md, not ${rel}.`);
  }

  // 3. frozen migrations
  let manifest = null;
  try { manifest = JSON.parse(fs.readFileSync(C.FROZEN_FILE, 'utf8')); } catch (e) { manifest = null; }
  if (manifest && Object.keys(manifest.files || {}).some((f) => f.toLowerCase() === key)) {
    C.deny(`Blocked: ${rel} belongs to a migration that has shipped (frozen). Never edit it. If it truly has a bug, tell the owner; a fix is a new migration appended after it.`);
  }
  if (manifest && key === 'db.js') {
    let current = '';
    try { current = fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n'); } catch (e) { current = ''; }
    const after = C.simulate(tool, ti, current);
    if (after === null) {
      C.deny('Blocked: db.js holds the frozen migrations and this edit could not be checked (old_string not found or not exact). Re-read db.js and retry with an exact edit.');
    }
    const region = C.frozenRegion(after, manifest.maxVersion);
    const helper = C.helperRegion(after);
    if (!region || C.sha256(region) !== manifest.dbRegionSha256 || !helper || (manifest.helperSha256 && C.sha256(helper) !== manifest.helperSha256)) {
      C.deny(`Blocked: this edit changes migrations up to v${manifest.maxVersion} (or safeAddColumn, which they use) in db.js. They have shipped (frozen). Append the next migration (v${manifest.maxVersion + 1}) after them instead, and see docs/migrations.md.`);
    }
  }

  // 4. hook infrastructure
  if (key === '.claude/hooks/frozen.json') {
    C.deny('Blocked: the frozen-migration manifest is never written by a tool. A release that ships a new migration re-writes it with `node .claude/hooks/lib/freeze.js write <version> <commit>`, which asks the owner first.');
  }
  if (key === '.delivery/maintenance') {
    C.ask('This writes the harness maintenance marker, which lifts the prompt on edits to the hook files, agent files, ags-* skills and settings. Allow only if you want harness maintenance today.');
  }
  if (INFRA.test(key) && !C.maintenanceOn(root)) {
    C.ask(`This edits the harness's own guards (${rel}). Allow only if you asked for a harness change. (Harness maintenance work uses a dated marker: .delivery/MAINTENANCE containing today's date.)`);
  }

  // 5 + 6. a change's status.md and locked-tests.txt
  const st = STATUS.exec(key);
  if (st) { checkStatus(root, rel, key, tool, ti); return; }
  const lk = LOCKFILE.exec(key);
  if (lk) {
    let stage = null;
    try { stage = C.frontMatter(fs.readFileSync(path.join(root, '.delivery', 'changes', lk[1].toUpperCase(), 'status.md'), 'utf8')).stage; } catch (e) { stage = null; }
    if (stage && !LOCKFILE_STAGES.includes(stage)) {
      C.deny(`Blocked: the list of locked baseline tests is written only while the tester works (stages ${LOCKFILE_STAGES.join(', ')}), not in "${stage}". Changing it later is a decision for the owner (decisions.md).`);
    }
    return;
  }

  // 7 + 8. application code and tests
  const isCode = CODE.some((re) => re.test(key));
  const isTest = TESTS.some((re) => re.test(key));
  if (!isCode && !isTest) return;
  const change = C.openChange(root);
  if (!change) {
    C.deny(`Blocked: ${rel} is ${isTest ? 'a test' : 'application code'} and no change is open. Harness rule: every code or test change belongs to a change (.delivery/changes/CHG-nnn). Tell the owner what you want to change and run the ags-deliver skill, which opens one.`);
  }
  const stage = change.fm.stage;
  if (!change.stageValid) C.deny(`Blocked: ${change.id}/status.md has the stage "${stage}", which is not legal. Legal stages: ${LEGAL}. Fix status.md.`);
  if (isTest) {
    const testStages = change.fm.kind === 'hotfix' ? ['analyzed', ...TEST_STAGES] : TEST_STAGES; // a hotfix writes its reproduction test first
    if (LOCK_STAGES.includes(stage) && C.isLocked(change, rel)) {
      C.deny(`Blocked: ${rel} is a locked baseline test of ${change.id} (it records how the app behaves today). Do not edit it to make code pass: fix the code, or stop and report the test as possibly wrong. Only the test plan stage may change it.`);
    }
    if (!testStages.includes(stage)) {
      C.deny(`Blocked: ${change.id} is at stage "${stage}", tests may be edited only in: ${testStages.join(', ')}. If a finding needs a test change, set the stage back to the stage that redoes it (see process.md, defect routing).`);
    }
    return;
  }
  if (!CODE_STAGES.includes(stage)) {
    C.deny(`Blocked: ${change.id} is at stage "${stage}", application code may be edited only in stage: ${CODE_STAGES.join(', ')} (after the design is approved and the test plan reviewed). Check ${change.id}/status.md and the ags-deliver skill.`);
  }
  if (change.fm.waiting_for && change.fm.waiting_for !== 'none') {
    C.deny(`Blocked: ${change.id} is waiting for the owner (${change.fm.waiting_for}). Ask the owner, record the answer, then continue.`);
  }
  const missing = C.approvalMissing(change);
  if (missing) C.deny(`Blocked: ${missing}. Record it (date, gate, "approved", what was approved) in decisions.md after the owner says yes, then continue.`);
}

run();
