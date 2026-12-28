#!/usr/bin/env node
'use strict';
// PostToolUse AND PostToolUseFailure hook for Bash / PowerShell. After a test / lint / build command it reads the result and,
// when it shows a failure (or that no test ran), adds a reminder to the agent's context: a failure may not be reported as done,
// and a baseline test may not be edited to make code pass. It never blocks (the command already ran); it makes a failure loud.
// Claude Code sends a command that exits non-zero to PostToolUseFailure (the text is in `error`, starting "Exit code N"), and a
// command that completed to PostToolUse (`tool_response` with stdout / stderr), so the same script is wired to both events.
const C = require('./lib/common');

const TEST_CMD = /\b(npm\s+(run\s+)?(test|verify|lint|harness:check|test:harness|test:integration[\w:-]*)|node\s+--test|electron\s+tests[\\/]|npx\s+vite\s+build|npm\s+run\s+(build|smoke:packaged))\b/;
const FAIL = [
  /ℹ fail\s+[1-9]/, /^# fail\s+[1-9]/m, /^\s*✖/m, /\bFAILED\b/, /AssertionError/, /npm ERR!/,
  /^\s*FAIL\s/m, /\berror\s+TS\d+/i, /\b[1-9]\d* problems? \([1-9]\d* errors?/,
];
const NONE_RAN = /ℹ tests\s+0\b|^# tests\s+0\b/m;

function text(input) {
  const parts = [];
  const r = input.tool_response;
  if (typeof r === 'string') parts.push(r);
  else if (r && typeof r === 'object') for (const k of ['stdout', 'stderr', 'output']) if (typeof r[k] === 'string') parts.push(r[k]);
  if (typeof input.error === 'string') parts.push(input.error);
  return parts.join('\n');
}

function run() {
  const input = C.readInput();
  if (!['Bash', 'PowerShell'].includes(input.tool_name)) return;
  const event = input.hook_event_name === 'PostToolUseFailure' ? 'PostToolUseFailure' : 'PostToolUse';
  const cmd = String((input.tool_input && input.tool_input.command) || '');
  if (!TEST_CMD.test(cmd)) return;
  const out = text(input);
  const failedEvent = event === 'PostToolUseFailure' || /^Exit code [1-9]/.test(String(input.error || ''));
  if (failedEvent || FAIL.some((re) => re.test(out))) {
    C.note(event, 'HARNESS: the last command shows a FAILURE (see the output above). Do not report this work as done or passing. ' +
      'Find the cause. Never edit a locked baseline test, delete a test or loosen an assertion just to make it pass: fix the code, or stop and tell the owner the test may be wrong. ' +
      'Window/integration suites can also fail when the screen is busy: re-run that one suite alone once before you decide it is a real failure, and log a flake in .delivery/flakes.md.');
  }
  if (NONE_RAN.test(out)) {
    C.note(event, 'HARNESS: the command ran 0 tests. That proves nothing. Check the test path / script name before claiming anything.');
  }
}

run();
