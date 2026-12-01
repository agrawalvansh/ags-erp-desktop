// shared/printPdf.js
// Sends a temp PDF to Windows printing via node-pdf-printer's PDFtoPrinter.exe directly.
// Invoking the binary with execFile avoids writing printTmp.bat into app.asar.unpacked.
//
// PDFtoPrinter.exe answers exit code 0 even when the printer does not exist or the PDF is missing (verified against the
// real exe), so the exit code alone can NOT tell success from failure. The checks that matter are therefore done BEFORE
// the exe is started: the PDF exists, and a chosen printer is really installed. Only what is left (the job is handed to
// the Windows spooler) is reported as "sent".
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

/** Resolve the directory and executable path for PDFtoPrinter.exe inside node-pdf-printer. */
function resolvePdfToPrinterPath(nodePdfPrinterEntry = require.resolve('node-pdf-printer')) {
  // app.asar -> app.asar.unpacked (but a path that is already ".unpacked" is left alone)
  const dir = path.dirname(nodePdfPrinterEntry).replace(/app\.asar(?!\.unpacked)/, 'app.asar.unpacked');
  return { dir, exePath: path.join(dir, 'PDFtoPrinter.exe') };
}

/** Case-insensitive match of a printer name against the installed printers (Windows names are not case sensitive). */
function findInstalledPrinter(printerName, installed) {
  const want = String(printerName || '').trim().toLowerCase();
  return (installed || []).find((n) => String(n).trim().toLowerCase() === want) || null;
}

/** A short message for the user instead of "Command failed: <full exe path and arguments>". */
function friendlyExecError(err) {
  const code = err && err.code;
  if (code === 'ENOENT') return 'The print helper (PDFtoPrinter.exe) could not be started. Reinstall the app or check antivirus quarantine.';
  if (code === 'EACCES' || code === 'EPERM') return 'The print helper (PDFtoPrinter.exe) was blocked from running. Check antivirus or Windows security settings.';
  if (err && err.killed) return 'Printing took too long and was stopped. Check that the printer is on and connected, then try again.';
  const first = String((err && err.message) || 'unknown error').split(/\r?\n/)[0];
  return first.replace(/^Command failed:.*$/i, `The print helper stopped with an error${code !== undefined ? ` (code ${code})` : ''}.`);
}

/**
 * Print `tempFile` using PDFtoPrinter.exe. Rejects with a clear Error if the PDF or the binary is missing, the chosen
 * printer is not installed, or the binary fails.
 * @param {string} tempFile
 * @param {string} [printerName]  empty = the Windows default printer
 * @param {{ dir?: string, exePath?: string, existsSync?: Function, execFileFn?: Function,
 *           listPrinters?: () => Promise<string[]>, timeoutMs?: number }} [deps]
 *   listPrinters: names of the installed printers. If it is not given, fails, or answers an empty list, the printer
 *   check is skipped (never block printing only because the list is unavailable).
 * @returns {Promise<void>}
 */
async function printWithPdfToPrinter(tempFile, printerName, deps = {}) {
  const resolved = deps.exePath && deps.dir ? { dir: deps.dir, exePath: deps.exePath } : resolvePdfToPrinterPath();
  const existsSync = deps.existsSync || fs.existsSync;
  const execFileFn = deps.execFileFn || execFile;

  if (!existsSync(resolved.exePath)) {
    throw new Error('Print helper (PDFtoPrinter.exe) is missing. Reinstall the app or check antivirus quarantine.');
  }
  if (!existsSync(tempFile)) {
    throw new Error('The PDF to print could not be found (it may have been removed by antivirus). Please try again.');
  }

  let chosen = printerName;
  if (printerName && deps.listPrinters) {
    let installed = [];
    try { installed = (await deps.listPrinters()) || []; } catch { installed = []; }
    if (installed.length > 0) {
      const match = findInstalledPrinter(printerName, installed);
      if (!match) throw new Error(`Printer "${printerName}" was not found on this computer. Choose another printer and try again.`);
      chosen = match;   // the exact installed spelling
    }
  }

  const args = chosen ? [tempFile, chosen] : [tempFile];
  await new Promise((resolve, reject) => {
    execFileFn(resolved.exePath, args, { cwd: resolved.dir, windowsHide: true, timeout: deps.timeoutMs || 60000 }, (err) => {
      if (err) reject(new Error(friendlyExecError(err)));
      else resolve();
    });
  });
}

module.exports = { resolvePdfToPrinterPath, printWithPdfToPrinter, findInstalledPrinter, friendlyExecError };
