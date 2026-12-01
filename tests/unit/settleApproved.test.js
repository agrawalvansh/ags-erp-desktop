// CHG-034: the approved accounts are stored as one-way fingerprints — never as readable names — and the match is exact.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fingerprintOf, normaliseName, APPROVED_FINGERPRINTS } = require('../../shared/settleApproved');

const root = path.join(__dirname, '..', '..');

test('the approved list: 19 unique sha256 fingerprints, sorted', () => {
  assert.equal(APPROVED_FINGERPRINTS.length, 19);
  assert.equal(new Set(APPROVED_FINGERPRINTS).size, 19);
  for (const f of APPROVED_FINGERPRINTS) assert.match(f, /^[0-9a-f]{64}$/);
  assert.deepEqual([...APPROVED_FINGERPRINTS], [...APPROVED_FINGERPRINTS].sort());
});

test('fingerprintOf: id AND name both count; case and spacing of the name do not', () => {
  assert.equal(normaliseName('  Sample   NAME '), 'sample name');
  assert.equal(fingerprintOf('AGS-C-3', 'Sample Name'), fingerprintOf('AGS-C-3', '  sample   name  '));
  assert.notEqual(fingerprintOf('AGS-C-3', 'Sample Name'), fingerprintOf('AGS-C-4', 'Sample Name'));       // same name, other id
  assert.notEqual(fingerprintOf('AGS-C-3', 'Sample Name'), fingerprintOf('AGS-C-3', 'Sample Name Two'));   // same id, other name
  assert.match(fingerprintOf('x', 'y'), /^[0-9a-f]{64}$/);
});

test('no customer name and no account id is written in the migration source or in db.js', () => {
  const src = fs.readFileSync(path.join(root, 'shared/settleApproved.js'), 'utf8');
  const list = src.slice(src.indexOf('APPROVED_FINGERPRINTS = ['), src.indexOf('];', src.indexOf('APPROVED_FINGERPRINTS = [')));
  assert.ok(!/AGS-C-\d+/.test(list), 'account ids must not appear in the approved list');
  assert.ok(!/[g-zG-Z]{3,}/.test(list.replace('APPROVED_FINGERPRINTS = [', '')), 'only hex fingerprints may be in the list');
  const dbjs = fs.readFileSync(path.join(root, 'db.js'), 'utf8');
  assert.ok(!/AGS-C-\d+/.test(dbjs.slice(dbjs.indexOf('version: 6'))), 'db.js must not name accounts');
  assert.ok(/settleApprovedAccounts\(db\)/.test(dbjs), 'migration v6 must call settleApprovedAccounts');
});
