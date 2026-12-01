// The printer drop-down: Electron's list by default, the old Windows script when AGS_PRINTER_LIST=script, and each one is the
// fallback of the other. The REAL handler code of main.cjs is cut out and run against stand-ins for the two sources.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', '..', 'main.cjs'), 'utf8').replace(/\r\n/g, '\n');
const start = src.indexOf("ipcMain.handle('print:listPrinters'");
const end = src.indexOf('\n});\n', start) + 4;
const handlerSource = src.slice(start, end);

function load({ env = {}, electron, script }) {
  let handler;
  const ipcMain = { handle: (name, fn) => { if (name === 'print:listPrinters') handler = fn; } };
  const mainWindow = { isDestroyed: () => false, webContents: { getPrintersAsync: async () => { if (electron instanceof Error) throw electron; return electron; } } };
  const NodePdfPrinter = { listPrinter: async () => { if (script instanceof Error) throw script; return script; } };
  const log = []; const consoleStub = { log: (m) => log.push(m), warn: (m) => log.push(m) };
  new Function('ipcMain', 'mainWindow', 'NodePdfPrinter', 'process', 'console', handlerSource)(ipcMain, mainWindow, NodePdfPrinter, { env }, consoleStub);
  return { call: () => handler(), log };
}
const E = [{ name: 'Brother (electron)', isDefault: false }, { name: 'SecurePrint', isDefault: true }];
const S = ['Brother (script)', 'SecurePrint'];

test('default: the Electron list is used, with the default printer name', async () => {
  const r = await load({ electron: E, script: S }).call();
  assert.equal(r.success, true); assert.deepEqual(r.printers, ['Brother (electron)', 'SecurePrint']);
  assert.equal(r.defaultPrinter, 'SecurePrint'); assert.equal(r.source, 'electron');
});

test('AGS_PRINTER_LIST=script: the old Windows script list is used (exactly like 2.6.2)', async () => {
  const r = await load({ env: { AGS_PRINTER_LIST: 'script' }, electron: E, script: S }).call();
  assert.deepEqual(r.printers, S); assert.equal(r.source, 'script');
});

test('each list is the fallback of the other (error or empty answer)', async () => {
  let r = await load({ electron: new Error('boom'), script: S }).call();
  assert.deepEqual(r.printers, S);
  r = await load({ electron: [], script: S }).call();
  assert.deepEqual(r.printers, S);
  r = await load({ env: { AGS_PRINTER_LIST: 'script' }, electron: E, script: new Error('no vbs') }).call();
  assert.deepEqual(r.printers, ['Brother (electron)', 'SecurePrint']);
});

test('both lists failing gives { success:false, printers: [] } — the dialog then offers only "Default Printer"', async () => {
  const r = await load({ electron: new Error('a'), script: new Error('b') }).call();
  assert.equal(r.success, false); assert.deepEqual(r.printers, []); assert.match(r.error, /b|a/);
});
