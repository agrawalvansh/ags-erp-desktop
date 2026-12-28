#!/usr/bin/env node
'use strict';
// PostToolUse hook for Bash. After a test / lint / build command it reads the output and, when it shows a failure (or that no
// test ran), adds a reminder to the agent's context: a failure may not be reported as done, and a baseline test may not be
// edited to make code pass. It never blocks (the command already ran); it makes a quiet failure loud.
const C = require('./lib/common');

const TEST_CMD = /\b(npm\s+(run\s+)?(test|verify|lint|harness:check|test:harness|test:integration[\w:-]*)|node\s+--test|electron\s+tests[\\/]|npx\s+vite\s+build|npm\s+run\s+(build|smoke:packaged))\b/;
const FAIL = [
  /ℹ fail\s+[1-9]/, /^# fail\s+[1-9]/m, /✖/, /\bFAILED\b/, /AssertionError/, /npm ERR!/, /\bERROR\b/,
  /\berror\s+TS\d+/i, /✗/, /\b[1-9]\d* problems? \([1-9]\d* errors?/,
];
const NONE_RAN = /ℹ tests\s+0\b|^# tests\s+0\b/m;

function text(resp) {
  if (resp === undefined || resp === null) return '';
  if (typeof resp === 'string') return resp;
  const parts = [];
  for (const k of ['stdout', 'stderr', 'output']) if (typeof resp[k] === 'string') parts.push(resp[k]);
  return parts.length ? parts.join('\n') : JSON.stringify(resp);
}

function run() {
  const input = C.readInput();
  if (input.tool_name !== 'Bash') return;
  const cmd = String((input.tool_input && input.tool_input.command) || '');
  if (!TEST_CMD.test(cmd)) return;
  const out = text(input.tool_response);
  const resp = input.tool_response || {};
  const failedExit = typeof resp.exit_code === 'number' && resp.exit_code !== 0;
  const failed = failedExit || FAIL.some((re) => re.test(out));
  if (failed) {
    C.note('PostToolUse', 'HARNESS: the last command shows a FAILURE (see the output above). Do not report this work as done or passing. ' +
      'Find the cause. Never edit a locked baseline test, delete a test or loosen an assertion just to make it pass: fix the code, or stop and tell the owner the test may be wrong. ' +
      'Window/integration suites can also fail when the screen is busy: re-run that one suite alone once before you decide it is a real failure.');
  }
  if (NONE_RAN.test(out)) {
    C.note('PostToolUse', 'HARNESS: the command ran 0 tests. That proves nothing. Check the test path / script name before claiming anything.');
  }
}

run();
