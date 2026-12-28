#!/usr/bin/env node
'use strict';
// PreToolUse hook for Bash. Blocks or asks before a shell command that breaks a harness rule:
//   deny : git tag (no release tags in this project), force push, any command that mentions the live app database folder
//   ask  : git push, destructive git (reset --hard, clean, branch -D, checkout -- / restore of the whole tree, stash drop),
//          any command that mentions docs/erp-PROD.db (the pristine copy of real data) unless it only copies or reads it
// This is a safety net, not a security boundary (a determined command can be written around it). The hard line for the live
// database is also in .claude/settings.json permissions.
const C = require('./lib/common');

const LIVE = /(AppData|APPDATA|\.config|Application Support)[\\/%]*[\\/]*(Roaming[\\/]+)?ags-erp|%APPDATA%[\\/]*ags-erp/i;
const PROD = /erp-PROD\.db/i;
// copying FROM the PROD copy, or the project's own read-only rehearsal script, is the intended use
const PROD_OK = [
  /^\s*(cp|copy|Copy-Item)\s+(-\S+\s+)*["']?[^\s"']*erp-PROD\.db["']?\s+\S+/i,
  /COMPARE_DB=\S*erp-PROD\.db[\s\S]*\breport:prod-readiness\b/i,
  /\breport:prod-readiness\b[\s\S]*COMPARE_DB=\S*erp-PROD\.db/i,
  /^\s*(ls|stat|wc|sha256sum|certutil|Get-FileHash|Get-Item|Test-Path|git\s+(ls-files|check-ignore|status|log))\b/i,
];

function run() {
  const input = C.readInput();
  if (input.tool_name !== 'Bash') return;
  const cmd = String((input.tool_input && input.tool_input.command) || '');
  if (!cmd.trim()) return;

  if (/\bgit\s+tag\b/.test(cmd) && !/\bgit\s+tag\s+(-l\b|--list\b|-n\b)/.test(cmd) && !/\bgit\s+tag\s*($|[|;&])/.test(cmd)) {
    C.deny('Blocked: no git tags are used for releases in this project (owner decision 2026-12-27). Listing tags (git tag -l) is fine.');
  }
  if (/\bgit\s+push\b[^|;&]*(--force\b|--force-with-lease\b|\s-f\b|--delete\b|\s:\S)/.test(cmd)) {
    C.deny('Blocked: force-push and deleting remote branches are not allowed from the harness. Ask the owner to do it.');
  }
  if (LIVE.test(cmd)) {
    C.deny('Blocked: this command mentions the live app data folder (AppData ... ags-erp). Harness rule: never touch the live database. Work on a copy (tests build their own temporary DB).');
  }
  if (PROD.test(cmd) && !PROD_OK.some((re) => re.test(cmd))) {
    C.ask('This command mentions docs/erp-PROD.db, the pristine copy of real data. Allow it only if it merely reads or copies the file. Never write to it.');
  }
  if (/\bgit\s+push\b/.test(cmd)) {
    C.ask('git push publishes work outside this machine. Allow only if the owner asked for this push (and no tag is involved).');
  }
  if (/\bgit\s+(reset\s+--hard|clean\s+-\S*f|branch\s+-D|stash\s+(drop|clear)|checkout\s+--\s|restore\s+(\.|:\/))/.test(cmd)) {
    C.ask('This git command can discard work that is not committed. Check what would be lost before allowing it.');
  }
}

run();
