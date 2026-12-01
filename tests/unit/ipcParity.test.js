// The IPC door has three parts that must agree: the handlers the main process registers, the allow-list in preload.js,
// and the channels the screens actually call. A channel that is called but not allowed fails silently in the app
// ("channel not allowed"); an allowed channel without a handler fails with "No handler registered".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const handlerChannels = new Set([
  ...[...read('ipcHandlers.js').matchAll(/ipcMain\.handle\(\s*['"`]([^'"`]+)['"`]/g)].map((m) => m[1]),
  ...[...read('main.cjs').matchAll(/ipcMain\.handle\(\s*['"`]([^'"`]+)['"`]/g)].map((m) => m[1]),
]);

const preload = read('preload.js');
const allowBlock = /ALLOWED_CHANNELS\s*=\s*new Set\(\[([\s\S]*?)\]\);/.exec(preload)[1];
const allowed = new Set([...allowBlock.matchAll(/^\s*['"]([^'"]+)['"]\s*,?\s*(?:\/\/.*)?$/gm)].map((m) => m[1]));

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : /\.(jsx?|cjs|mjs)$/.test(e.name) ? [path.join(dir, e.name)] : []);
const called = new Set();
for (const f of walk(path.join(root, 'src'))) {
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/\.invoke\(\s*['"`]([a-zA-Z]+:[a-zA-Z]+)['"`]/g)) called.add(m[1]);
}
// the shorthand methods of preload.js call invoke with a literal too
for (const m of preload.matchAll(/ipcRenderer\.invoke\(\s*['"`]([a-zA-Z]+:[a-zA-Z]+)['"`]/g)) called.add(m[1]);

test('the allow-list is not empty and the handlers were found (the test itself is not blind)', () => {
  assert.ok(allowed.size > 60, `allow-list has ${allowed.size} channels`);
  assert.ok(handlerChannels.size > 60, `${handlerChannels.size} handlers found`);
});

test('every allowed channel has a registered handler', () => {
  const missing = [...allowed].filter((c) => !handlerChannels.has(c));
  assert.deepEqual(missing, [], `allowed but nobody handles them: ${missing.join(', ')}`);
});

test('every channel a screen calls is on the allow-list', () => {
  const blocked = [...called].filter((c) => !allowed.has(c));
  assert.deepEqual(blocked, [], `called by the screens but rejected by preload.js: ${blocked.join(', ')}`);
});

test('every registered handler is reachable (allowed) — no dead handler is left behind', () => {
  const dead = [...handlerChannels].filter((c) => !allowed.has(c));
  assert.deepEqual(dead, [], `registered but not allowed (dead or a forgotten allow-list entry): ${dead.join(', ')}`);
});
