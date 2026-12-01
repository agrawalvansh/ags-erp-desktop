// shared/printPdf.js
// Sends a temp PDF to Windows printing via node-pdf-printer's PDFtoPrinter.exe directly.
// Invoking the binary with execFile avoids writing printTmp.bat into app.asar.unpacked and surfaces missing
// binaries or non-zero exit codes instead of hiding failures behind `exit /b 0`.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

/** Resolve the directory and executable path for PDFtoPrinter.exe inside node-pdf-printer. */
function resolvePdfToPrinterPath(nodePdfPrinterEntry = require.resolve('node-pdf-printer')) {
  const dir = path.dirname(nodePdfPrinterEntry).replace('app.asar', 'app.asar.unpacked');
  return { dir, exePath: path.join(dir, 'PDFtoPrinter.exe') };
}

/**
 * Print `tempFile` using PDFtoPrinter.exe. Rejects with a clear Error if the binary is missing or fails.
 * @param {string} tempFile
 * @param {string} [printerName]
 * @param {{ dir?: string, exePath?: string, existsSync?: Function, execFileFn?: Function }} [deps]
 * @returns {Promise<void>}
 */
function printWithPdfToPrinter(tempFile, printerName, deps = {}) {
  const resolved = deps.exePath && deps.dir ? { dir: deps.dir, exePath: deps.exePath } : resolvePdfToPrinterPath();
  const existsSync = deps.existsSync || fs.existsSync;
  const execFileFn = deps.execFileFn || execFile;

  if (!existsSync(resolved.exePath)) {
    return Promise.reject(
      new Error('Print helper (PDFtoPrinter.exe) is missing. Reinstall the app or check antivirus quarantine.')
    );
  }

  const args = printerName ? [tempFile, printerName] : [tempFile];
  return new Promise((resolve, reject) => {
    execFileFn(resolved.exePath, args, { cwd: resolved.dir, windowsHide: true }, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

module.exports = { resolvePdfToPrinterPath, printWithPdfToPrinter };

