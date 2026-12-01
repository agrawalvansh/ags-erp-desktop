// Integration test for the paper choice in the print dialog: the REAL usePdfActions hook and PrinterSelectionModal run in
// Electron with a fake window.api.   npm run test:integration:paper-dialog
// A5 is selected every time the dialog opens; choosing A4 rebuilds the PDF for A4; Print and Save use the chosen paper.
const { app, BrowserWindow } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-paperdlg-'));
let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };
const R = (f) => JSON.stringify(path.join(root, f).replace(/\\/g, '/'));

esbuild.buildSync({
  stdin: {
    contents: `
      import React from 'react';
      import { createRoot } from 'react-dom/client';
      import { Toaster } from 'react-hot-toast';
      import usePdfActions from ${R('src/hooks/usePdfActions.jsx')};
      import PrinterSelectionModal from ${R('src/components/PrinterSelectionModal.jsx')};
      window.__built = []; window.__calls = [];
      window.api = { invoke: async (ch, p) => { window.__calls.push({ ch, p }); if (ch === 'print:listPrinters') return { success: true, printers: ['HP LaserJet', 'Brother DCP-B7620DW'], defaultPrinter: 'Brother DCP-B7620DW' };
        if (ch === 'print:pdf') return { success: true }; if (ch === 'print:savePdf') return { success: true, filePath: 'C:\\\\\\\\Users\\\\\\\\x\\\\\\\\Downloads\\\\\\\\' + p.fileName + '.pdf' }; return { success: true }; } };
      const generate = (paper) => { window.__built.push(paper); return { pdfBase64: 'PDF-' + paper, fileName: 'Order - O-C-1', paper }; };
      function App() {
        const pdf = usePdfActions();
        return (<div><button id="open" onClick={() => pdf.openPdf(generate, { count: 3 })}>Open the dialog</button>
          <PrinterSelectionModal {...pdf.modalProps} title="Print Order" subtitle={pdf.pending?.fileName} /><Toaster /></div>);
      }
      createRoot(document.getElementById('root')).render(<App />);`,
    resolveDir: root, loader: 'jsx',
  },
  bundle: true, outfile: path.join(tmp, 'bundle.js'), format: 'iife', jsx: 'automatic', logLevel: 'error',
  nodePaths: [path.join(root, 'node_modules')], loader: { '.js': 'jsx' },
});
const css = fs.readdirSync(path.join(root, 'dist', 'assets')).find((f) => f.endsWith('.css'));
fs.writeFileSync(path.join(tmp, 'page.html'), `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="file:///${path.join(root, 'dist', 'assets', css).replace(/\\/g, '/')}"><body style="font-family:'Inter Variable',system-ui"><div id="root"></div><script src="bundle.js"></script></body>`);

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 560, height: 700, show: true, x: 30, y: 30 });
  const js = (c) => win.webContents.executeJavaScript(c);
  const sleep = (ms = 120) => new Promise((r) => setTimeout(r, ms));
  const selected = () => js(`(document.querySelector('input[name="print-paper-size"]:checked')||{}).value`);
  const lastCall = (ch) => js(`window.__calls.filter(c=>c.ch==='${ch}').slice(-1)[0]`);
  try {
    await win.loadFile(path.join(tmp, 'page.html')); await sleep(500);
    await js(`document.getElementById('open').click()`); await sleep(400);
    assert.equal(await selected(), 'A5'); assert.deepEqual(await js('window.__built'), ['A5']);
    ok('the dialog opens on A5 and the PDF is built for A5');

    assert.equal(await js(`[...document.querySelectorAll('input[name="print-paper-size"]')].map(i=>i.value).join(',')`), 'A5,A4');
    assert.match(await js(`document.querySelector('fieldset legend').textContent`), /Paper size/);
    ok('a "Paper size" choice with A5 and A4 is shown in the dialog');

    await js(`document.querySelector('input[value="A4"]').click()`); await sleep(250);
    assert.equal(await selected(), 'A4'); assert.deepEqual(await js('window.__built'), ['A5', 'A4']);
    ok('choosing A4 rebuilds the PDF for A4');

    await js(`[...document.querySelectorAll('button')].find(b=>/^Print$/.test(b.textContent.trim())).click()`); await sleep(400);
    const printed = await lastCall('print:pdf');
    assert.equal(printed.p.pdfBase64, 'PDF-A4'); ok('Print sends the A4 PDF to the printer');

    await js(`document.getElementById('open').click()`); await sleep(400);
    assert.equal(await selected(), 'A5'); ok('opening the dialog again is back on A5 (the default every time)');

    await js(`document.querySelector('input[value="A4"]').click()`); await sleep(250);
    await js(`[...document.querySelectorAll('button')].find(b=>/Save as PDF/.test(b.textContent)).click()`); await sleep(400);
    const saved = await lastCall('print:savePdf');
    assert.equal(saved.p.pdfBase64, 'PDF-A4'); ok('Save as PDF writes the A4 PDF');

    await js(`document.getElementById('open').click()`); await sleep(400);
    await js(`document.querySelector('input[value="A5"]').click()`); await sleep(200);
    await js(`[...document.querySelectorAll('button')].find(b=>/^Print$/.test(b.textContent.trim())).click()`); await sleep(400);
    assert.equal((await lastCall('print:pdf')).p.pdfBase64, 'PDF-A5'); ok('with A5 chosen, Print sends the A5 PDF');

    await js(`document.getElementById('open').click()`); await sleep(400);
    assert.match(await js(`document.querySelector('select').options[0].textContent`), /Default Printer \(Brother DCP-B7620DW\)/);
    fs.writeFileSync(path.join(tmp, 'dialog.png'), (await win.webContents.capturePage()).toPNG());
    ok('the default printer is named in the dialog as before (screenshot saved)');
    console.log(`\nAll ${passed} checks passed.`); console.log('SCREENSHOT ' + path.join(tmp, 'dialog.png'));
    app.exit(0);
  } catch (e) { console.error('\n✖ FAILED:', e && e.stack || e); app.exit(1); }
});
