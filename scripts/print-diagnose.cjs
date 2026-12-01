// PRINT DIAGNOSE — sends a few small test pages to ONE printer and records, for each, what really happened:
//   • the exit code / error text of PDFtoPrinter.exe (the program the app uses to print), and
//   • whether a job reached the Windows print queue (spooler) — checked every 250 ms for 12 seconds.
// It answers: "does PDFtoPrinter print a plain PDF? the 2.6.2 PDFs? the 2.7.0 PDFs (A4 and A5)? and the Windows route?"
//
//   $env:PRINTER="Brother DCP-B7640DW"; npm run print:diagnose          (prints up to 5 sheets)
//   $env:DRY="1" builds the test PDFs but sends nothing.   optional: $env:ONLY="1,3"  (run only these tests)   $env:BASELINE="c7c9209"  (git commit with the 2.6.2 PDF generators)
//
// Runs inside Electron (like the other scripts) so the app's own PDF code can be used. Needs no window.
const { app } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const { execFile, execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const printer = process.env.PRINTER || '';
const baseline = process.env.BASELINE || 'c7c9209';
const only = (process.env.ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-printdiag-'));
const exe = path.join(root, 'node_modules', 'node-pdf-printer', 'src', 'PDFtoPrinter.exe');
const run = (cmd, args, opts = {}) => new Promise((resolve) => execFile(cmd, args, { windowsHide: true, ...opts }, (error, stdout, stderr) => resolve({ error, stdout: String(stdout || ''), stderr: String(stderr || '') })));
const items = Array.from({ length: 3 }, (_, i) => ({ productName: 'Test product ' + (i + 1), size: '1 Kg', quantity: 2, packingType: 'Pc', sellingPrice: 100, amount: 200, code: 'T' + i }));
const sample = (paper) => ({ qsId: 'QS-TEST', saleDate: '2026-12-01', invoiceItems: items, total: 600, roundOff: 0, grandTotal: 600, remark: 'print diagnose', ...(paper ? { paper } : {}) });

function bundle(srcRoot, outName) {
  const entry = path.join(tmp, outName + '-entry.js');
  fs.writeFileSync(entry, `export { generateQuickSalePDF } from ${JSON.stringify(path.join(srcRoot, 'src/modules/quick-sales/generateQuickSalePDF.js').replace(/\\/g, '/'))};`);
  const out = path.join(tmp, outName + '.cjs');
  require('esbuild').buildSync({ entryPoints: [entry], outfile: out, bundle: true, platform: 'node', format: 'cjs', logLevel: 'error', loader: { '.js': 'jsx' }, nodePaths: [path.join(root, 'node_modules')] });
  return require(out);
}
const writePdf = (name, base64) => { const p = path.join(tmp, name); fs.writeFileSync(p, Buffer.from(base64, 'base64')); return p; };

// a PDF written by hand (no library, no fonts but the built-in one): the control
function controlPdf() {
  const text = 'BT /F1 24 Tf 60 760 Td (PRINT DIAGNOSE - control page) Tj ET';
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let pdf = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, 'latin1').toString('base64');
}

// watch the Windows print queue of this printer for `ms`; returns the distinct jobs seen
function watchQueue(ms) {
  const ps = `$seen=@{}; $end=(Get-Date).AddMilliseconds(${ms}); while((Get-Date) -lt $end){ Get-PrintJob -PrinterName '${printer.replace(/'/g, "''")}' -ErrorAction SilentlyContinue | ForEach-Object { $seen["$($_.Id)|$($_.DocumentName)|$($_.JobStatus)"]=1 }; Start-Sleep -Milliseconds 250 }; $seen.Keys -join ';'`;
  return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps]).then((r) => r.stdout.trim().split(';').filter(Boolean));
}

async function sendWithPdfToPrinter(file) {
  const watcher = watchQueue(12000);
  await new Promise((r) => setTimeout(r, 600));
  const started = Date.now();
  const res = await run(exe, [file, printer], { cwd: path.dirname(exe), timeout: 60000 });
  const jobs = await watcher;
  return { code: res.error ? (res.error.code ?? 'error') : 0, error: res.error ? String(res.error.message).split('\n')[0] : '', stderr: res.stderr.trim().slice(0, 200), ms: Date.now() - started, jobs };
}
async function sendWithWindows(file) {
  const watcher = watchQueue(12000);
  await new Promise((r) => setTimeout(r, 600));
  const ps = `Start-Process -FilePath '${file.replace(/'/g, "''")}' -Verb PrintTo -ArgumentList '"${printer.replace(/'/g, "''")}"' -WindowStyle Hidden`;
  const res = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps]);
  const jobs = await watcher;
  return { code: res.error ? 'error' : 0, error: res.error ? String(res.error.message).split('\n')[0].slice(0, 160) : '', stderr: res.stderr.trim().slice(0, 200), ms: 0, jobs };
}

app.whenReady().then(async () => {
  try {
    if (!printer) throw new Error('Set PRINTER to the exact printer name, e.g. $env:PRINTER="Brother DCP-B7640DW"');
    if (!fs.existsSync(exe)) throw new Error('PDFtoPrinter.exe not found at ' + exe);
    // PDF generators: this tree (2.7.0) and the 2.6.2 baseline from git
    const cur = bundle(root, 'cur');
    const oldRoot = path.join(tmp, 'old'); fs.mkdirSync(oldRoot);
    const tarFile = path.join(tmp, 'old.tar');
    execFileSync('git', ['archive', '--format=tar', '-o', tarFile, baseline, 'src'], { cwd: root });
    const winTar = path.join(process.env.SystemRoot || 'C:\Windows', 'System32', 'tar.exe');   // Windows' own tar (GNU tar from Git reads "C:" as a remote host)
    execFileSync(fs.existsSync(winTar) ? winTar : 'tar', ['-xf', tarFile, '-C', oldRoot]);
    const old = bundle(oldRoot, 'old');
    const tests = [
      { n: '1', label: 'control: plain hand-made PDF (A4)', file: writePdf('diag-1-control.pdf', controlPdf()), how: 'pdftoprinter' },
      { n: '2', label: '2.6.2 quick-sale PDF (A4)', file: writePdf('diag-2-v262-a4.pdf', old.generateQuickSalePDF(sample()).pdfBase64), how: 'pdftoprinter' },
      { n: '3', label: '2.7.0 quick-sale PDF, A4', file: writePdf('diag-3-v270-a4.pdf', cur.generateQuickSalePDF(sample('A4')).pdfBase64), how: 'pdftoprinter' },
      { n: '4', label: '2.7.0 quick-sale PDF, A5', file: writePdf('diag-4-v270-a5.pdf', cur.generateQuickSalePDF(sample('A5')).pdfBase64), how: 'pdftoprinter' },
      { n: '5', label: 'Windows route (PrintTo) with the 2.7.0 A4 PDF', file: path.join(tmp, 'diag-3-v270-a4.pdf'), how: 'windows' },
    ].filter((t) => only.length === 0 || only.includes(t.n));
    console.log(`Printer: ${printer}\nTemp   : ${tmp}\n`);
    const rows = [];
    for (const t of tests) {
      if (process.env.DRY === '1') { console.log(`→ test ${t.n}: ${t.label} — DRY RUN, file ${fs.statSync(t.file).size} bytes, header ${fs.readFileSync(t.file).subarray(0, 8).toString('latin1')}`); continue; }
      console.log(`→ test ${t.n}: ${t.label} ...`);
      const r = t.how === 'windows' ? await sendWithWindows(t.file) : await sendWithPdfToPrinter(t.file);
      rows.push({ n: t.n, label: t.label, ...r });
      console.log(`   exit: ${r.code}${r.error ? ' (' + r.error + ')' : ''}${r.stderr ? ' stderr: ' + r.stderr : ''} | job in Windows queue: ${r.jobs.length ? 'YES ' + r.jobs.join(' ; ') : 'NO'}`);
    }
    console.log('\nSUMMARY (test · PDFtoPrinter/Windows exit · job reached the Windows queue)');
    for (const r of rows) console.log(`  ${r.n}  ${String(r.code).padEnd(6)} ${r.jobs.length ? 'job seen   ' : 'NO JOB seen'}  ${r.label}`);
    console.log('\nNow tell me which of the tests physically came out of the printer.');
  } catch (e) {
    console.error('✖ ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
  }
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  app.exit(process.exitCode || 0);
});
