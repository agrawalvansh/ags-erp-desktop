// pdfActions.js is an ES module (used by the Vite build) — load it with a dynamic import.
// These tests pin the messages every printable page shows, so "saved" / "sent" is never claimed unless the
// main process said so, and a cancelled Save dialog is never reported as a save.
const test = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');
const path = require('node:path');

const load = () => import(pathToFileURL(path.join(__dirname, '..', '..', 'src', 'utils', 'pdfActions.js')).href);
const pdf = { pdfBase64: 'QQ==', fileName: 'Invoice_E-1' };

test('saveAsPdf: saved -> status saved with the real path', async () => {
  const { saveAsPdf } = await load();
  const calls = [];
  const r = await saveAsPdf(async (ch, p) => { calls.push([ch, p]); return { success: true, filePath: 'C:\\Users\\x\\Downloads\\Invoice_E-1.pdf' }; }, pdf);
  assert.equal(r.status, 'saved');
  assert.equal(r.filePath, 'C:\\Users\\x\\Downloads\\Invoice_E-1.pdf');
  assert.deepEqual(calls, [['print:savePdf', pdf]]);
});

test('saveAsPdf: cancelled dialog is NOT reported as saved', async () => {
  const { saveAsPdf } = await load();
  const r = await saveAsPdf(async () => ({ success: false, canceled: true }), pdf);
  assert.equal(r.status, 'canceled');
  assert.match(r.message, /cancelled — no file was saved/);
});

test('saveAsPdf: error from the main process, a missing answer and a thrown error all say "Failed to save PDF"', async () => {
  const { saveAsPdf } = await load();
  assert.match((await saveAsPdf(async () => ({ success: false, error: 'EPERM: denied' }), pdf)).message, /Failed to save PDF: EPERM: denied/);
  assert.match((await saveAsPdf(async () => undefined, pdf)).message, /Failed to save PDF: unknown error/);
  const r = await saveAsPdf(async () => { throw new Error('ipc down'); }, pdf);
  assert.equal(r.status, 'error');
  assert.match(r.message, /Failed to save PDF: ipc down/);
});

test('sendToPrinter: success names the printer, or the default printer', async () => {
  const { sendToPrinter } = await load();
  const calls = [];
  const invoke = async (ch, p) => { calls.push([ch, p]); return { success: true }; };
  assert.deepEqual(await sendToPrinter(invoke, { ...pdf, printerName: 'HP LaserJet' }), { ok: true, message: 'Print job sent successfully to HP LaserJet' });
  assert.deepEqual(await sendToPrinter(invoke, { ...pdf, printerName: '' }), { ok: true, message: 'Print job sent successfully to the default printer' });
  assert.equal(calls[1][1].printerName, undefined, 'empty selection means "use the default printer"');
});

test('sendToPrinter: failures never say "sent"', async () => {
  const { sendToPrinter } = await load();
  const a = await sendToPrinter(async () => ({ success: false, error: 'spooler stopped' }), pdf);
  assert.deepEqual(a, { ok: false, message: 'Failed to print: spooler stopped' });
  const b = await sendToPrinter(async () => ({ success: false }), pdf);
  assert.equal(b.message, 'Failed to print: unknown error');
  const c = await sendToPrinter(async () => { throw new Error('boom'); }, pdf);
  assert.deepEqual(c, { ok: false, message: 'Print failed: boom' });
});

test('listPrinters: names only; any failure gives an empty list (default printer is used)', async () => {
  const { listPrinters } = await load();
  assert.deepEqual((await listPrinters(async () => ({ success: true, printers: ['A', '', '  ', 'B', null] }))).printers, ['A', 'B']);
  assert.deepEqual((await listPrinters(async () => ({ success: false, error: 'x' }))).printers, []);
  assert.deepEqual((await listPrinters(async () => { throw new Error('x'); })).printers, []);
  assert.deepEqual((await listPrinters(async () => ({ success: true }))).printers, []);
});

test('splitFilePath: file name and folder from a Windows or a forward-slash path', async () => {
  const { splitFilePath } = await load();
  assert.deepEqual(splitFilePath('C:\\Users\\someone\\Downloads\\Quick Sale - QS-14.pdf'),
    { name: 'Quick Sale - QS-14.pdf', folder: 'C:\\Users\\someone\\Downloads' });
  assert.deepEqual(splitFilePath('/home/x/Invoice.pdf'), { name: 'Invoice.pdf', folder: '/home/x' });
  assert.deepEqual(splitFilePath('Invoice.pdf'), { name: 'Invoice.pdf', folder: '' });
  assert.deepEqual(splitFilePath(undefined), { name: '', folder: '' });
});

test('showInFolder: ok only when the main process revealed the file; otherwise a clear message', async () => {
  const { showInFolder } = await load();
  const calls = [];
  assert.deepEqual(await showInFolder(async (ch, p) => { calls.push([ch, p]); return { success: true }; }, 'C:\\a.pdf'), { ok: true });
  assert.deepEqual(calls, [['print:showInFolder', { filePath: 'C:\\a.pdf' }]]);
  assert.equal((await showInFolder(async () => ({ success: false, error: 'The file is no longer there (moved or deleted)' }), 'C:\\a.pdf')).message,
    'Could not open the folder: The file is no longer there (moved or deleted)');
  assert.match((await showInFolder(async () => { throw new Error('ipc down'); }, 'C:\\a.pdf')).message, /Could not open the folder: ipc down/);
});

test('listPrinters: names plus the system default printer; missing or bad data is simply "no default"', async () => {
  const { listPrinters } = await load();
  assert.deepEqual(await listPrinters(async () => ({ success: true, printers: ['A', 'HP LaserJet', ''], defaultPrinter: ' HP LaserJet ' })),
    { printers: ['A', 'HP LaserJet'], defaultPrinter: 'HP LaserJet' });
  assert.deepEqual(await listPrinters(async () => ({ success: true, printers: ['A'] })), { printers: ['A'], defaultPrinter: '' }, 'older answer without a default');
  assert.deepEqual(await listPrinters(async () => ({ success: true, printers: ['A'], defaultPrinter: 42 })), { printers: ['A'], defaultPrinter: '' });
  assert.deepEqual(await listPrinters(async () => ({ success: false })), { printers: [], defaultPrinter: '' });
  assert.deepEqual(await listPrinters(async () => { throw new Error('x'); }), { printers: [], defaultPrinter: '' });
});

test('sendToPrinter: with no printer chosen the system default is still used, and the message names it', async () => {
  const { sendToPrinter } = await load();
  const calls = [];
  const invoke = async (ch, p) => { calls.push(p); return { success: true }; };
  const r = await sendToPrinter(invoke, { ...pdf, printerName: '', defaultPrinter: 'HP LaserJet' });
  assert.equal(r.message, 'Print job sent successfully to HP LaserJet (default printer)');
  assert.equal(calls[0].printerName, undefined, 'still sent WITHOUT a printer name = the system default, exactly as before');
  assert.equal((await sendToPrinter(invoke, { ...pdf, printerName: 'Canon', defaultPrinter: 'HP LaserJet' })).message, 'Print job sent successfully to Canon');
  assert.equal((await sendToPrinter(invoke, { ...pdf, printerName: '' })).message, 'Print job sent successfully to the default printer');
});

test('printerTargetName formats selected printer, named default, or fallback default', async () => {
  const { printerTargetName } = await load();
  assert.equal(printerTargetName({ printerName: 'Brother DCP-B7640DW', defaultPrinter: 'HP' }), 'Brother DCP-B7640DW');
  assert.equal(printerTargetName({ printerName: '', defaultPrinter: 'Brother DCP-B7640DW' }), 'Brother DCP-B7640DW (default printer)');
  assert.equal(printerTargetName({}), 'the default printer');
});

test('usePdfActions closes the dialog before waiting on print and updates the loading toast with the result', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'hooks', 'usePdfActions.jsx'), 'utf8');
  const confirmBlock = src.slice(src.indexOf('const confirmPrint'), src.indexOf('const savePdf'));
  const closeIdx = confirmBlock.indexOf('closeModal()');
  const loadingIdx = confirmBlock.indexOf('toast.loading(');
  const sendIdx = confirmBlock.indexOf('await sendToPrinter(');
  assert.ok(closeIdx > 0 && loadingIdx > closeIdx && sendIdx > loadingIdx, 'closeModal -> toast.loading -> await sendToPrinter');
  assert.match(confirmBlock, /toast\.success\(result\.message,\s*\{\s*id:\s*toastId\s*\}\)/);
  assert.match(confirmBlock, /toast\.error\(result\.message,\s*\{\s*id:\s*toastId\s*\}\)/);
});
