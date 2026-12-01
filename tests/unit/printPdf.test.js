const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { resolvePdfToPrinterPath, printWithPdfToPrinter } = require('../../shared/printPdf');

test('resolvePdfToPrinterPath maps app.asar to app.asar.unpacked', () => {
  const entry = path.join('C:', 'app', 'resources', 'app.asar', 'node_modules', 'node-pdf-printer', 'src', 'index.js');
  const { dir, exePath } = resolvePdfToPrinterPath(entry);
  assert.equal(dir, path.join('C:', 'app', 'resources', 'app.asar.unpacked', 'node_modules', 'node-pdf-printer', 'src'));
  assert.equal(exePath, path.join(dir, 'PDFtoPrinter.exe'));
});

test('printWithPdfToPrinter rejects when PDFtoPrinter.exe is missing', async () => {
  let called = false;
  await assert.rejects(
    () =>
      printWithPdfToPrinter('C:\\tmp\\doc.pdf', 'Brother DCP-B7640DW', {
        dir: 'C:\\printer',
        exePath: 'C:\\printer\\PDFtoPrinter.exe',
        existsSync: () => false,
        execFileFn: () => {
          called = true;
        },
      }),
    /PDFtoPrinter\.exe.*missing/i
  );
  assert.equal(called, false);
});

test('printWithPdfToPrinter passes file, optional printerName, cwd, and propagates errors', async () => {
  const calls = [];
  await printWithPdfToPrinter('C:\\tmp\\doc.pdf', 'Brother DCP-B7640DW', {
    dir: 'C:\\printer',
    exePath: 'C:\\printer\\PDFtoPrinter.exe',
    existsSync: () => true,
    execFileFn: (exe, args, opts, cb) => {
      calls.push({ exe, args, opts });
      cb(null);
    },
  });
  await printWithPdfToPrinter('C:\\tmp\\doc.pdf', '', {
    dir: 'C:\\printer',
    exePath: 'C:\\printer\\PDFtoPrinter.exe',
    existsSync: () => true,
    execFileFn: (exe, args, opts, cb) => {
      calls.push({ exe, args, opts });
      cb(null);
    },
  });
  assert.deepEqual(calls[0], {
    exe: 'C:\\printer\\PDFtoPrinter.exe',
    args: ['C:\\tmp\\doc.pdf', 'Brother DCP-B7640DW'],
    opts: { cwd: 'C:\\printer', windowsHide: true },
  });
  assert.deepEqual(calls[1], {
    exe: 'C:\\printer\\PDFtoPrinter.exe',
    args: ['C:\\tmp\\doc.pdf'],
    opts: { cwd: 'C:\\printer', windowsHide: true },
  });

  await assert.rejects(
    () =>
      printWithPdfToPrinter('C:\\tmp\\doc.pdf', 'Brother DCP-B7640DW', {
        dir: 'C:\\printer',
        exePath: 'C:\\printer\\PDFtoPrinter.exe',
        existsSync: () => true,
        execFileFn: (_exe, _args, _opts, cb) => cb(new Error('spawn EACCES')),
      }),
    /spawn EACCES/
  );
});

