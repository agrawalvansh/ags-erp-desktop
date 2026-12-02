// A data file that db.js refuses (too old / broken) must stay untouched: main.cjs has to show the error and RETURN before it registers
// handlers, runs the quick-sale cleanup, writes app_state.last_app_version or starts any job. db.js itself refuses before creating anything
// (tests/integration/chg035-v7-startup.cjs proves the file stays byte-identical); this guard keeps main.cjs from writing afterwards.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const main = fs.readFileSync(path.join(__dirname, '..', '..', 'main.cjs'), 'utf8').replace(/\r\n/g, '\n');

test('main.cjs: with db.dbError it shows the error box, quits and returns before ANY other start-up work', () => {
  const guard = main.indexOf('if (db.dbError) {');
  assert.ok(guard > 0, 'the dbError guard exists');
  const block = main.slice(guard, main.indexOf('\n}\n', guard) + 3);
  assert.ok(block.includes('dialog.showErrorBox(') && block.includes('db.dbError') && block.includes('app.quit()') && /\n\s+return;\n/.test(block), 'error box, quit and return');
  // everything that can write to the database or start a job comes AFTER the guard
  for (const later of ["require('./ipcHandlers')", 'registerIpcHandlers(ipcMain', 'runQsCleanup()', "INSERT OR REPLACE INTO app_state", 'runNotificationScanner()', 'setInterval(', 'app.requestSingleInstanceLock()']) {
    const at = main.indexOf(later);
    assert.ok(at > guard, `${later} must come after the dbError guard (found at ${at}, guard at ${guard})`);
  }
  // and nothing before the guard touches the database except opening it and the foreign-key pragma
  const before = main.slice(0, guard);
  assert.ok(!/db\.prepare\(/.test(before), 'no db.prepare before the guard');
  assert.ok(!/db\.exec\(/.test(before), 'no db.exec before the guard');
});
