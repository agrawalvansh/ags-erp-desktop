#!/usr/bin/env node
'use strict';
// Frozen-migration manifest tool.
//   node .claude/hooks/lib/freeze.js write [maxVersion]   record the fingerprints of what has shipped (run when a release ships)
//   node .claude/hooks/lib/freeze.js check                compare the working files with the manifest (exit 1 on a difference)
// The manifest (.claude/hooks/frozen.json) holds: the highest FROZEN migration version in db.js, the SHA-256 of the text of
// db.js from `const MIGRATIONS = [` to the end of that migration, and the SHA-256 of whole files that belong to a shipped
// migration (shared/invoiceItemsAdhoc.js). A released migration is never edited: the next one is appended after it.
const fs = require('fs');
const path = require('path');
const { frozenRegion, sha256, FROZEN_FILE, projectRoot } = require('./common');

const root = projectRoot({ cwd: path.join(__dirname, '..', '..', '..') });
const WHOLE_FILES = ['shared/invoiceItemsAdhoc.js'];

function compute(max) {
  const dbText = fs.readFileSync(path.join(root, 'db.js'), 'utf8');
  const region = frozenRegion(dbText, max);
  if (!region) throw new Error(`cannot find migration v${max} in db.js`);
  const files = {};
  for (const f of WHOLE_FILES) files[f] = sha256(fs.readFileSync(path.join(root, f), 'utf8'));
  return { maxVersion: max, dbRegionSha256: sha256(region), files };
}

function check() {
  const manifest = JSON.parse(fs.readFileSync(FROZEN_FILE, 'utf8'));
  const now = compute(manifest.maxVersion);
  const problems = [];
  if (now.dbRegionSha256 !== manifest.dbRegionSha256) problems.push(`db.js: migrations up to v${manifest.maxVersion} were changed`);
  for (const f of Object.keys(manifest.files)) {
    if (now.files[f] !== manifest.files[f]) problems.push(`${f}: belongs to a shipped migration and was changed`);
  }
  return problems;
}

if (require.main === module) {
  const cmd = process.argv[2];
  if (cmd === 'write') {
    const max = Number(process.argv[3] || 7);
    fs.writeFileSync(FROZEN_FILE, JSON.stringify(compute(max), null, 2) + '\n');
    console.log(`frozen manifest written for migrations up to v${max}`);
  } else if (cmd === 'check') {
    const problems = check();
    if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
    console.log('frozen migrations unchanged');
  } else {
    console.error('usage: freeze.js write [maxVersion] | check');
    process.exit(2);
  }
}

module.exports = { compute, check, WHOLE_FILES };
