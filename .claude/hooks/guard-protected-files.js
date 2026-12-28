#!/usr/bin/env node
'use strict';
// PreToolUse hook for Edit | Write | MultiEdit.  Blocks (exit 2, reason on stderr) a file change that breaks a harness rule:
//   1. database files (.db / .sqlite) and anything inside the live AppData folder of the app: never written through a tool
//   2. the reviewer agent writes only its own review files
//   3. shipped (frozen) migrations: the edit is simulated; if the frozen text of db.js would change, it is refused
//   4. application code and tests only while an open change is in the right stage (see STAGES below)
//   5. baseline tests listed in the change's locked-tests.txt are read-only after the test plan stage
// Everything else (docs/, .claude/, .delivery/, README ...) is not guarded here.
const fs = require('fs');
const path = require('path');
const C = require('./lib/common');

const CODE = [
  /^src\//, /^shared\//, /^ipcHandlers\.js$/, /^db\.js$/, /^main\.cjs$/, /^preload\.js$/, /^index\.html$/,
  /^package(-lock)?\.json$/, /^vite\.config\.\w+$/, /^eslint[\w.]*\.(m?js|cjs)$/, /^icons\//,
  /^scripts\/(?!check-harness\.js$)/, /^backend\//,
];
const TESTS = [/^tests\//];
// stages in which an edit is allowed (the stage names are defined in .claude/skills/ags-deliver and docs/harness/process.md)
const CODE_STAGES = ['building'];
const TEST_STAGES = ['test-planned', 'building', 'verified'];
// stages in which the locked baseline tests are read-only
const LOCK_STAGES = ['design-reviewed', 'building', 'built', 'verified', 'qa-done', 'final-reviewed'];
const DB_FILE = /\.(db|db-wal|db-shm|sqlite3?|sqlite-wal)$/i;
const LIVE_DIR = /[\\/](AppData|\.config|Library[\\/]Application Support)[\\/]+(Roaming[\\/]+)?ags-erp([\\/]|$)/i;
const REVIEW_FILE = /^\.delivery\/changes\/CHG-\d+\/(review-[\w.-]+|ac-trace)\.md$/;

function run() {
  const input = C.readInput();
  const tool = input.tool_name;
  if (!['Edit', 'Write', 'MultiEdit'].includes(tool)) return;
  const ti = input.tool_input || {};
  const file = String(ti.file_path || ti.path || '');
  if (!file) return;
  const root = C.projectRoot(input);
  const rel = C.relPath(root, file);

  // 1. database files
  if (DB_FILE.test(file) || LIVE_DIR.test(file)) {
    C.deny(`Blocked: ${file} is a database file. Harness rule: never write to the live app database or to docs/erp-PROD.db / docs/erp.db through a tool. Use a temporary copy created by the test helpers.`);
  }
  if (rel === null) return; // outside the repo: not ours to guard

  // 2. reviewer agent: only its own files
  if (input.agent_type === 'ags-reviewer' && !REVIEW_FILE.test(rel)) {
    C.deny(`Blocked: the reviewer is read-only on the project. It may write only .delivery/changes/CHG-nnn/review-*.md or ac-trace.md, not ${rel}.`);
  }

  // 3. frozen migrations
  let manifest = null;
  try { manifest = JSON.parse(fs.readFileSync(C.FROZEN_FILE, 'utf8')); } catch (e) { manifest = null; }
  if (manifest && Object.prototype.hasOwnProperty.call(manifest.files || {}, rel)) {
    C.deny(`Blocked: ${rel} belongs to a migration that has shipped (frozen). Never edit it. If it truly has a bug, tell the owner; a fix is a new migration appended after it.`);
  }
  if (manifest && rel === 'db.js') {
    let current = '';
    // the Edit tool matches text with LF line endings, so the file is read the same way
    try { current = fs.readFileSync(path.join(root, 'db.js'), 'utf8').replace(/\r\n/g, '\n'); } catch (e) { current = ''; }
    const after = C.simulate(tool, ti, current);
    if (after === null) {
      C.deny('Blocked: db.js holds the frozen migrations and this edit could not be checked (old_string not found or not exact). Re-read db.js and retry with an exact edit.');
    }
    const region = C.frozenRegion(after, manifest.maxVersion);
    if (!region || C.sha256(region) !== manifest.dbRegionSha256) {
      C.deny(`Blocked: this edit changes migrations up to v${manifest.maxVersion} in db.js, which have shipped (frozen). Append the next migration (v${manifest.maxVersion + 1}) after them instead, and see docs/migrations.md.`);
    }
  }

  // 4 + 5. application code and tests need an open change in the right stage
  const isCode = CODE.some((re) => re.test(rel));
  const isTest = TESTS.some((re) => re.test(rel));
  if (!isCode && !isTest) return;
  const change = C.openChange(root);
  if (!change) {
    C.deny(`Blocked: ${rel} is ${isTest ? 'a test' : 'application code'} and no change is open. Harness rule: every code or test change belongs to a change (.delivery/changes/CHG-nnn). Tell the owner what you want to change and run the ags-deliver skill, which opens one.`);
  }
  const stage = change.fm.stage;
  if (isTest) {
    if (LOCK_STAGES.includes(stage) && C.lockedTests(change).includes(rel)) {
      C.deny(`Blocked: ${rel} is a locked baseline test of ${change.id} (it records how the app behaves today). Do not edit it to make code pass: fix the code, or stop and report the test as possibly wrong. Only the test plan stage may change it.`);
    }
    if (!TEST_STAGES.includes(stage)) {
      C.deny(`Blocked: ${change.id} is at stage "${stage}", tests may be edited only in: ${TEST_STAGES.join(', ')}.`);
    }
  } else if (!CODE_STAGES.includes(stage)) {
    C.deny(`Blocked: ${change.id} is at stage "${stage}", application code may be edited only in stage: ${CODE_STAGES.join(', ')} (after the design is approved and the test plan is reviewed). Check ${change.id}/status.md and the ags-deliver skill.`);
  }
}

run();
