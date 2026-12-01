// src/utils/pdfActions.js
// The three things every printable page does with a generated PDF, with ONE set of messages:
//   - list the installed printers
//   - send the PDF to a printer
//   - save the PDF through the native "Save as" dialog
// Each function takes `invoke` (window.api.invoke) so it can be tested without Electron, and returns plain
// data (never throws). A message says "saved" / "sent" only when the main process confirmed it.

/**
 * Printers for the print dialog: { printers: [names], defaultPrinter: 'name of the system default' | '' }.
 * When the list cannot be read both are empty and the dialog simply says "Default Printer".
 */
export async function listPrinters(invoke) {
  try {
    const res = await invoke('print:listPrinters');
    if (!res?.success || !Array.isArray(res.printers)) return { printers: [], defaultPrinter: '' };
    const defaultPrinter = typeof res.defaultPrinter === 'string' ? res.defaultPrinter.trim() : '';
    return { printers: res.printers.filter((p) => p && p.trim()), defaultPrinter };
  } catch {
    return { printers: [], defaultPrinter: '' };
  }
}

/** Human-readable printer name for toast messages. */
export function printerTargetName({ printerName, defaultPrinter } = {}) {
  return printerName || (defaultPrinter ? `${defaultPrinter} (default printer)` : 'the default printer');
}

/** { ok:true, message } | { ok:false, message } */
export async function sendToPrinter(invoke, { pdfBase64, printerName, fileName, defaultPrinter }) {
  try {
    // An empty printerName still means "use the system default printer" — only the wording of the message uses its name.
    const res = await invoke('print:pdf', { pdfBase64, printerName: printerName || undefined, fileName });
    const target = printerTargetName({ printerName, defaultPrinter });
    if (res?.success) return { ok: true, message: `Print job sent successfully to ${target}` };
    return { ok: false, message: `Failed to print: ${res?.error || 'unknown error'}` };
  } catch (err) {
    return { ok: false, message: `Print failed: ${err?.message || 'Unknown error'}` };
  }
}

/** { status:'saved', filePath, message } | { status:'canceled', message } | { status:'error', message } */
export async function saveAsPdf(invoke, { pdfBase64, fileName }) {
  try {
    const res = await invoke('print:savePdf', { pdfBase64, fileName });
    if (res?.success) return { status: 'saved', filePath: res.filePath, message: 'PDF saved successfully:' };
    if (res?.canceled) return { status: 'canceled', message: 'Save cancelled — no file was saved' };
    return { status: 'error', message: `Failed to save PDF: ${res?.error || 'unknown error'}` };
  } catch (err) {
    return { status: 'error', message: `Failed to save PDF: ${err?.message || 'unknown error'}` };
  }
}

/** "C:\Users\x\Downloads\Quick Sale - QS-14.pdf" -> { name: "Quick Sale - QS-14.pdf", folder: "C:\Users\x\Downloads" } */
export function splitFilePath(filePath) {
  const p = String(filePath || '');
  const i = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/'));
  return i < 0 ? { name: p, folder: '' } : { name: p.slice(i + 1), folder: p.slice(0, i) };
}

/** Reveal a saved PDF in Explorer. { ok:true } | { ok:false, message } */
export async function showInFolder(invoke, filePath) {
  try {
    const res = await invoke('print:showInFolder', { filePath });
    if (res?.success) return { ok: true };
    return { ok: false, message: `Could not open the folder: ${res?.error || 'unknown error'}` };
  } catch (err) {
    return { ok: false, message: `Could not open the folder: ${err?.message || 'unknown error'}` };
  }
}
