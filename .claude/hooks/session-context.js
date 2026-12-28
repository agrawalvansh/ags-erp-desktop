#!/usr/bin/env node
'use strict';
// SessionStart hook (startup | resume | clear | compact). Whatever it prints becomes context for the agent, so a context
// reset or a new day never loses where the work stands. Reads only structured fields (front matter of status.md).
const fs = require('fs');
const path = require('path');
const C = require('./lib/common');

const clean = (s) => String(s === undefined ? '' : s).replace(/[\r\n`]+/g, ' ').trim().slice(0, 240);

function run() {
  const input = C.readInput();
  const root = C.projectRoot(input);
  let version = 'unknown';
  try {
    const m = /^\*\*Version:\*\*\s*(\S+)/m.exec(fs.readFileSync(path.join(root, '.claude', 'HARNESS.md'), 'utf8'));
    if (m) version = m[1];
  } catch (e) { return; } // no harness in this folder: stay silent
  const change = C.openChange(root);
  const lines = [`[AGS harness ${version}] state at ${clean(input.source || 'session start')}`];
  if (!change) {
    lines.push('No change is open. Application code and tests are locked until one is (hook guard-protected-files).');
    lines.push('If the owner asks for a code or test change, run the ags-deliver skill: it opens a change (CHG-nnn) and runs the loop.');
  } else {
    const f = change.fm;
    lines.push(`Open change ${change.id}: ${clean(f.title)} (effort: ${clean(f.effort)})`);
    lines.push(`Stage: ${clean(f.stage)}. Waiting for: ${clean(f.waiting_for) || 'none'}.`);
    lines.push(`Next action (from status.md): ${clean(f.next_action) || '(none recorded: read status.md)'}`);
    lines.push('Before every stage, invoke the matching ags-* skill with the Skill tool; do not work from memory of a skill.');
    lines.push('Read .delivery/changes/' + change.id + '/status.md and decisions.md before doing anything else.');
  }
  process.stdout.write(lines.join('\n') + '\n');
}

run();
