const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('path');
const { resolvePdfToPrinterPath, printWithPdfToPrinter, findInstalledPrinter, friendlyExecError } = require('../../shared/printPdf');

const base = { dir: 'C:\\printer', exePath: 'C:\\printer\\PDFtoPrinter.exe', existsSync: () => true };
const okExec = (calls) => (exe, args, opts, cb) => { calls.push({ exe, args, opts }); cb(null); };

test('resolvePdfToPrinterPath maps app.asar to app.asar.unpacked', () => {
  const entry = path.join('C:', 'app', 'resources', 'app.asar', 'node_modules', 'node-pdf-printer', 'src', 'index.js');
  const { dir, exePath } = resolvePdfToPrinterPath(entry);
  assert.equal(dir, path.join('C:', 'app', 'resources', 'app.asar.unpacked', 'node_modules', 'node-pdf-printer', 'src'));
  assert.equal(exePath, path.join(dir, 'PDFtoPrinter.exe'));
});

test('resolvePdfToPrinterPath never doubles ".unpacked" on a path that is already unpacked', () => {
  const entry = path.join('C:', 'app', 'resources', 'app.asar.unpacked', 'node_modules', 'node-pdf-printer', 'src', 'index.js');
  assert.ok(!resolvePdfToPrinterPath(entry).dir.includes('unpacked.unpacked'));
  assert.ok(resolvePdfToPrinterPath(entry).dir.includes('app.asar.unpacked'));
});

test('printWithPdfToPrinter rejects when PDFtoPrinter.exe is missing', async () => {
  let called = false;
  await assert.rejects(
    () => printWithPdfToPrinter('C:\\tmp\\doc.pdf', 'Brother', { ...base, existsSync: () => false, execFileFn: () => { called = true; } }),
    /PDFtoPrinter\.exe.*missing/i
  );
  assert.equal(called, false);
});

test('printWithPdfToPrinter rejects when the PDF file is missing (the exe would say "success" anyway)', async () => {
  let called = false;
  await assert.rejects(
    () => printWithPdfToPrinter('C:\\tmp\\gone.pdf', 'Brother', { ...base, existsSync: (p) => p === base.exePath, execFileFn: () => { called = true; } }),
    /PDF to print could not be found/i
  );
  assert.equal(called, false);
});

test('printWithPdfToPrinter passes file, optional printerName, cwd and a timeout, and propagates errors', async () => {
  const calls = [];
  await printWithPdfToPrinter('C:\\tmp\\doc.pdf', 'Brother DCP-B7640DW', { ...base, execFileFn: okExec(calls) });
  await printWithPdfToPrinter('C:\\tmp\\doc.pdf', '', { ...base, execFileFn: okExec(calls) });
  assert.deepEqual(calls[0], { exe: 'C:\\printer\\PDFtoPrinter.exe', args: ['C:\\tmp\\doc.pdf', 'Brother DCP-B7640DW'], opts: { cwd: 'C:\\printer', windowsHide: true, timeout: 60000 } });
  assert.deepEqual(calls[1], { exe: 'C:\\printer\\PDFtoPrinter.exe', args: ['C:\\tmp\\doc.pdf'], opts: { cwd: 'C:\\printer', windowsHide: true, timeout: 60000 } });
  await assert.rejects(
    () => printWithPdfToPrinter('C:\\tmp\\doc.pdf', 'Brother', { ...base, execFileFn: (_e, _a, _o, cb) => cb(Object.assign(new Error('spawn x ENOENT'), { code: 'ENOENT' })) }),
    /could not be started/
  );
});

// ── the fix: an unknown printer is refused BEFORE the exe runs ──
test('unknown printer name: rejected with a clear message, PDFtoPrinter.exe is never started', async () => {
  const calls = [];
  await assert.rejects(
    () => printWithPdfToPrinter('C:\\tmp\\doc.pdf', 'Brother Typo', { ...base, execFileFn: okExec(calls), listPrinters: async () => ['Brother DCP-B7640DW', 'SecurePrint'] }),
    /Printer "Brother Typo" was not found/
  );
  assert.equal(calls.length, 0);
});

test('known printer: runs; the match ignores letter case and trailing spaces and uses the installed spelling', async () => {
  const calls = [];
  await printWithPdfToPrinter('C:\\tmp\\doc.pdf', ' brother dcp-b7640dw ', { ...base, execFileFn: okExec(calls), listPrinters: async () => ['Brother DCP-B7640DW', 'SecurePrint'] });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].args, ['C:\\tmp\\doc.pdf', 'Brother DCP-B7640DW']);
  assert.equal(findInstalledPrinter('SECUREPRINT', ['SecurePrint']), 'SecurePrint');
  assert.equal(findInstalledPrinter('x', ['y']), null);
});

test('printer list unavailable (throws / empty / not given): the check is skipped and printing goes on', async () => {
  for (const listPrinters of [async () => { throw new Error('no window'); }, async () => [], undefined]) {
    const calls = [];
    await printWithPdfToPrinter('C:\\tmp\\doc.pdf', 'Anything', { ...base, execFileFn: okExec(calls), listPrinters });
    assert.equal(calls.length, 1, 'must not block printing only because the printer list is unavailable');
  }
});

test('default printer (no name): the printer list is not even asked', async () => {
  let asked = false; const calls = [];
  await printWithPdfToPrinter('C:\\tmp\\doc.pdf', '', { ...base, execFileFn: okExec(calls), listPrinters: async () => { asked = true; return []; } });
  assert.equal(asked, false); assert.deepEqual(calls[0].args, ['C:\\tmp\\doc.pdf']);
});

test('friendlyExecError: short messages, never the full "Command failed: <exe> <args>" line', () => {
  assert.match(friendlyExecError({ code: 'ENOENT', message: 'spawn C:\\x ENOENT' }), /could not be started/);
  assert.match(friendlyExecError({ code: 'EACCES', message: 'spawn EACCES' }), /blocked/);
  assert.match(friendlyExecError({ killed: true, message: 'x' }), /took too long/);
  const generic = friendlyExecError({ code: 3, message: 'Command failed: C:\\printer\\PDFtoPrinter.exe "C:\\Users\\me\\doc.pdf" "Brother"\nstderr text' });
  assert.match(generic, /stopped with an error \(code 3\)/);
  assert.ok(!generic.includes('PDFtoPrinter.exe "'), generic);
});

// ── the main.cjs handler itself: the REAL print:pdf source is cut out and run against stand-ins ──
const mainSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'main.cjs'), 'utf8').replace(/\r\n/g, '\n');
const hStart = mainSrc.indexOf("ipcMain.handle('print:pdf'");
const handlerSource = mainSrc.slice(hStart, mainSrc.indexOf('\n});\n', hStart) + 4);

function loadHandler({ platform = 'win32', installed = ['Brother DCP-B7640DW'], execCalls = [], legacyCalls = [] } = {}) {
  let handler;
  const ipcMain = { handle: (name, fn) => { if (name === 'print:pdf') handler = fn; } };
  const listInstalledPrinterNames = async () => installed;
  // the real shared function, with the exe and the file system faked at its edge
  const printWithPdfToPrinterStub = (file, printer, deps) => printWithPdfToPrinter(file, printer, { ...deps, dir: 'C:\\p', exePath: 'C:\\p\\PDFtoPrinter.exe', execFileFn: okExec(execCalls), existsSync: (p) => p === 'C:\\p\\PDFtoPrinter.exe' || fs.existsSync(p) });
  const NodePdfPrinter = { printFiles: async (files, name) => { legacyCalls.push({ files, name }); } };
  new Function('ipcMain', 'fs', 'os', 'path', 'NodePdfPrinter', 'printWithPdfToPrinter', 'listInstalledPrinterNames', 'process', 'setTimeout', 'console', handlerSource)(
    ipcMain, fs, os, path, NodePdfPrinter, printWithPdfToPrinterStub, listInstalledPrinterNames, { platform }, () => 0, { warn() {}, log() {} });
  return handler;
}
const pdf64 = Buffer.from('%PDF-1.4 test').toString('base64');

test('print:pdf (Windows): an unknown printer returns { success:false, error } and nothing is sent', async () => {
  const execCalls = [];
  const r = await loadHandler({ execCalls })(null, { pdfBase64: pdf64, printerName: 'Brother Typo', fileName: 'inv' });
  assert.equal(r.success, false); assert.match(r.error, /not found on this computer/); assert.equal(execCalls.length, 0);
});

test('print:pdf (Windows): an installed printer is sent to PDFtoPrinter.exe, the default printer needs no name', async () => {
  const execCalls = [];
  const h = loadHandler({ execCalls });
  assert.deepEqual(await h(null, { pdfBase64: pdf64, printerName: 'brother dcp-b7640dw', fileName: 'inv' }), { success: true });
  assert.equal(execCalls[0].args[1], 'Brother DCP-B7640DW'); assert.ok(execCalls[0].args[0].endsWith('inv.pdf'));
  assert.deepEqual(await h(null, { pdfBase64: pdf64, fileName: 'inv' }), { success: true });
  assert.equal(execCalls[1].args.length, 1);
});

test('print:pdf: no PDF data is refused; a file name can not escape the temp folder', async () => {
  const execCalls = [];
  const h = loadHandler({ execCalls });
  assert.deepEqual(await h(null, { pdfBase64: '', printerName: 'Brother DCP-B7640DW' }), { success: false, error: 'No PDF data provided' });
  await h(null, { pdfBase64: pdf64, printerName: 'Brother DCP-B7640DW', fileName: '..\\..\\evil' });
  assert.ok(path.dirname(execCalls[0].args[0]).startsWith(os.tmpdir()), execCalls[0].args[0]);
});

test('print:pdf (not Windows): the old node-pdf-printer path is used and the printer check is not involved', async () => {
  const legacyCalls = []; const execCalls = [];
  const r = await loadHandler({ platform: 'linux', legacyCalls, execCalls })(null, { pdfBase64: pdf64, printerName: 'Anything', fileName: 'x' });
  assert.equal(r.success, true); assert.equal(legacyCalls.length, 1); assert.equal(execCalls.length, 0);
});

test('source guard: the Windows branch of print:pdf passes the installed-printer list to the sender', () => {
  assert.match(handlerSource, /printWithPdfToPrinter\(tempFile, printerName, \{ listPrinters: listInstalledPrinterNames \}\)/);
  assert.match(mainSrc, /const listInstalledPrinterNames = async \(\) =>/);
  assert.ok(!/printTmp\.bat/.test(handlerSource), 'print:pdf must not go back to the generated .bat');
});
