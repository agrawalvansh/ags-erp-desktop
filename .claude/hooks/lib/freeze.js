#!/usr/bin/env node
'use strict';
// Frozen-migration manifest tool.
//   node .claude/hooks/lib/freeze.js write <maxVersion> <releaseCommit>   record what has shipped (ONLY when a release shipped;
//                                                                         the owner says so - guard-bash asks before it runs)
//   node .claude/hooks/lib/freeze.js check                               compare the working files AND the release commit in git
// The manifest (.claude/hooks/frozen.json) holds: the highest FROZEN migration version in db.js, the SHA-256 of db.js from
// `const MIGRATIONS = [` to the end of that migration, the SHA-256 of `safeAddColumn` (the helper every shipped migration calls),
// the SHA-256 of whole files that belong to a shipped migration, and the git commit that shipped them. `check` also recomputes
// the db.js fingerprint from that commit in git, so a manifest re-written after an unauthorised edit is caught.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { frozenRegion, helperRegion, sha256, FROZEN_FILE, projectRoot } = require('./common');

const root = projectRoot({ cwd: path.join(__dirname, '..', '..', '..') });
const WHOLE_FILES = ['shared/invoiceItemsAdhoc.js'];

function fingerprints(dbText, max) {
  const region = frozenRegion(dbText, max);
  const helper = helperRegion(dbText);
  if (!region) throw new Error(`cannot find migration v${max} in db.js`);
  if (!helper) throw new Error('cannot find safeAddColumn in db.js');
  return { dbRegionSha256: sha256(region), helperSha256: sha256(helper) };
}

function compute(max, releaseCommit) {
  const files = {};
  for (const f of WHOLE_FILES) files[f] = sha256(fs.readFileSync(path.join(root, f), 'utf8'));
  return { maxVersion: max, ...fingerprints(fs.readFileSync(path.join(root, 'db.js'), 'utf8'), max), files, releaseCommit };
}

/** @returns {{problems:string[], notes:string[]}} */
function check() {
  const manifest = JSON.parse(fs.readFileSync(FROZEN_FILE, 'utf8'));
  const problems = []; const notes = [];
  const now = fingerprints(fs.readFileSync(path.join(root, 'db.js'), 'utf8'), manifest.maxVersion);
  if (now.dbRegionSha256 !== manifest.dbRegionSha256) problems.push(`db.js: migrations up to v${manifest.maxVersion} were changed`);
  if (now.helperSha256 !== manifest.helperSha256) problems.push('db.js: safeAddColumn (used by shipped migrations) was changed');
  for (const f of Object.keys(manifest.files)) {
    const h = sha256(fs.readFileSync(path.join(root, f), 'utf8'));
    if (h !== manifest.files[f]) problems.push(`${f}: belongs to a shipped migration and was changed`);
  }
  if (manifest.releaseCommit) {
    try {
      const shipped = execFileSync('git', ['show', `${manifest.releaseCommit}:db.js`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 20 * 1024 * 1024 });
      const g = fingerprints(shipped, manifest.maxVersion);
      if (g.dbRegionSha256 !== manifest.dbRegionSha256 || g.helperSha256 !== manifest.helperSha256) {
        problems.push(`frozen.json does not match db.js at the release commit ${manifest.releaseCommit} (the manifest was re-written after the release)`);
      }
      for (const f of Object.keys(manifest.files)) {
        const text = execFileSync('git', ['show', `${manifest.releaseCommit}:${f}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 20 * 1024 * 1024 });
        if (sha256(text) !== manifest.files[f]) problems.push(`frozen.json does not match ${f} at the release commit ${manifest.releaseCommit}`);
      }
    } catch (e) { notes.push(`git check skipped (could not read ${manifest.releaseCommit}:db.js)`); }
  } else notes.push('manifest has no releaseCommit: the git comparison is off');
  return { problems, notes };
}

if (require.main === module) {
  const cmd = process.argv[2];
  if (cmd === 'write') {
    const max = Number(process.argv[3]); const commit = process.argv[4];
    if (!max || !commit) { console.error('usage: freeze.js write <maxVersion> <releaseCommit>'); process.exit(2); }
    fs.writeFileSync(FROZEN_FILE, JSON.stringify(compute(max, commit), null, 2) + '\n');
    console.log(`frozen manifest written for migrations up to v${max} (release commit ${commit})`);
  } else if (cmd === 'check') {
    const { problems, notes } = check();
    notes.forEach((n) => console.log('note: ' + n));
    if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
    console.log('frozen migrations unchanged');
  } else {
    console.error('usage: freeze.js write <maxVersion> <releaseCommit> | check');
    process.exit(2);
  }
}

module.exports = { compute, check, fingerprints, WHOLE_FILES };
