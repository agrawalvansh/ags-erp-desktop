// WINDOW test of the Quick Sale screen with the optional customer name / mobile / address (2.8.0).
// The REAL CreateQuickSales.jsx + ListQuickSales.jsx run in an Electron window, talking through real IPC to the REAL db.js +
// ipcHandlers.js on a TEMPORARY data folder (never %APPDATA%). Real key presses are sent; the printer is replaced by a stub that
// only records the PDF it is given (nothing is printed, nothing is saved to disk).
//   npm run test:integration:quick-sale-ui      (needs `npx vite build` first: it uses the built stylesheet in dist/)
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-qsui-'));
app.setPath('userData', path.join(tmp, 'userdata')); fs.mkdirSync(path.join(tmp, 'userdata'));
let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };
const R = (f) => JSON.stringify(path.join(root, f).replace(/\\/g, '/'));

// real backend on a temporary database
const origLog = console.log; console.log = () => {};
const db = require(path.join(root, 'db.js')); console.log = origLog;
assert.equal(db.dbError, null, String(db.dbError));
require(path.join(root, 'ipcHandlers.js'))(ipcMain, db);
const printed = [];
ipcMain.handle('print:listPrinters', async () => ({ success: true, printers: ['Test Printer'], defaultPrinter: 'Test Printer' }));
ipcMain.handle('print:pdf', async (_e, p) => { printed.push(p); return { success: true }; });   // stub: records the PDF, prints nothing

// a tiny preload: the same `window.api.invoke` the app has, nothing else
fs.writeFileSync(path.join(tmp, 'preload.cjs'), `
  const { contextBridge, ipcRenderer } = require('electron');
  contextBridge.exposeInMainWorld('api', {
    invoke: (c, p) => ipcRenderer.invoke(c, p),
    getProducts: (p) => ipcRenderer.invoke('products:getAll', p),
  });`);

esbuild.buildSync({
  stdin: {
    contents: `
      import React from 'react';
      import { createRoot } from 'react-dom/client';
      import { createMemoryRouter, RouterProvider } from 'react-router-dom';
      import { Toaster } from 'react-hot-toast';
      import CreateQuickSale from ${R('src/modules/quick-sales/CreateQuickSales.jsx')};
      import ListQuickSales from ${R('src/modules/quick-sales/ListQuickSales.jsx')};
      const router = createMemoryRouter([
        { path: '/quick-sales/create', element: <CreateQuickSale /> },
        { path: '/quick-sales/list', element: <ListQuickSales /> },
        { path: '/quick-sales/:qsId', element: <CreateQuickSale /> },
      ], { initialEntries: ['/quick-sales/create'] });
      window.__router = router;
      createRoot(document.getElementById('root')).render(<><Toaster /><RouterProvider router={router} /></>);`,
    resolveDir: root, loader: 'jsx',
  },
  bundle: true, outfile: path.join(tmp, 'bundle.js'), format: 'iife', jsx: 'automatic', logLevel: 'error',
  nodePaths: [path.join(root, 'node_modules')], loader: { '.js': 'jsx' },
});
const css = fs.readdirSync(path.join(root, 'dist', 'assets')).find((f) => f.endsWith('.css'));
fs.writeFileSync(path.join(tmp, 'page.html'), `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="file:///${path.join(root, 'dist', 'assets', css).replace(/\\/g, '/')}"><body style="font-family:'Segoe UI',sans-serif"><div id="root"></div><script src="bundle.js"></script></body>`);

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1200, height: 900, show: true, x: 20, y: 20,
    webPreferences: { preload: path.join(tmp, 'preload.cjs'), contextIsolation: true, nodeIntegration: false } });
  win.webContents.on('console-message', (e) => { if (e.level === 'error') console.log('[renderer error]', String(e.message).slice(0, 300)); });
  const js = (c) => win.webContents.executeJavaScript(c);
  const sleep = (ms = 150) => new Promise((r) => setTimeout(r, ms));
  const wait = async (cond, label, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await js(cond)) return; await sleep(80); } throw new Error('timed out waiting for: ' + label); };
  // a window that lost the OS focus (the person using the PC while the test runs) fires no focus / key events: take it back first
  const focus = async (id) => { if (!win.isFocused() || !(await js('document.hasFocus()'))) { win.show(); win.focus(); win.webContents.focus(); await sleep(150); } return js(`document.getElementById('${id}').focus()`); };
  const active = () => js('document.activeElement && document.activeElement.id');
  const val = (id) => js(`document.getElementById('${id}').value`);
  const type = async (text) => { win.webContents.insertText(text); await sleep(60); };
  const key = async (keyCode, modifiers = []) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await sleep(120); };
  const text = () => js('document.body.innerText');
  const buttons = () => js(`[...document.querySelectorAll('button')].map(b => b.textContent.trim()).filter(Boolean)`);
  const qs = () => db.prepare('SELECT * FROM quick_sales ORDER BY qs_id').all();
  const rows = () => js(`[...document.querySelectorAll('tbody tr')].filter(r => !/No items added|No quick sales found/.test(r.textContent)).length`);
  const fail = async (e) => { console.error('\n✖ FAILED:', (e && e.stack) || e); try { console.error('last keys:', JSON.stringify((await js('window.__keys')).slice(-8)), '| db rows:', qs().length); console.error('page text:', (await text()).replace(/\s+/g, ' ').slice(0, 900)); } catch { /* ignore */ } cleanup(1); };

  try {
    await win.loadFile(path.join(tmp, 'page.html'));
    await wait(`!!document.getElementById('qs-customer-name')`, 'the Quick Sale page');
    await wait(`/QS-\\d+/.test(document.body.innerText)`, 'the next QS number');
    win.focus(); await sleep(300);
    await js(`window.__keys = []; document.addEventListener('keydown', (e) => window.__keys.push(e.key + '|ctrl=' + e.ctrlKey), true)`);

    // 1 ── typing: focus stays in the field, Tab goes name → mobile → address
    await focus('qs-customer-name'); await type('Ram Lal');
    assert.equal(await active(), 'qs-customer-name'); assert.equal(await val('qs-customer-name'), 'Ram Lal');
    await key('Tab'); assert.equal(await active(), 'qs-mobile-number'); await type('98765 43210');
    await key('Tab'); assert.equal(await active(), 'qs-address'); await type('Shop 4, Main Road');
    await sleep(500);
    assert.equal(await active(), 'qs-address', 'focus must not be pulled away while typing');
    assert.deepEqual([await val('qs-customer-name'), await val('qs-mobile-number'), await val('qs-address')], ['Ram Lal', '98765 43210', 'Shop 4, Main Road']);
    ok('the three boxes take typing, keep the focus, and Tab moves name → mobile → address');

    // 2 ── Enter inside the boxes does nothing harmful
    await key('Enter'); await sleep(300);
    assert.equal(await rows(), 0, 'no row appears'); assert.equal(qs().length, 0, 'nothing is saved by Enter');
    assert.ok(!/add at least one item/i.test(await text()), 'Enter must not trigger Save'); assert.equal(await val('qs-address'), 'Shop 4, Main Road');
    ok('Enter in a customer box neither adds an item nor saves');

    // 3 ── the leave-page guard reacts to typed details even with no item yet
    await js(`window.__router.navigate('/quick-sales/list')`); await sleep(500);
    assert.match(await text(), /unsaved changes/i); assert.ok((await buttons()).includes('Stay on Page'));
    await js(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Stay on Page').click()`); await sleep(300);
    assert.equal(await val('qs-customer-name'), 'Ram Lal', 'staying keeps what was typed');
    ok('typing only the customer details already counts as unsaved work (leave-page warning appears; Stay keeps the values)');

    // 4 ── add an item with real typing, then Ctrl+S while the cursor is in the address box
    await focus('qs-product'); await type('Test Soap'); await focus('qs-qty'); await type('2'); await focus('qs-rate'); await type('50'); await key('Enter');
    await wait(`[...document.querySelectorAll('tbody tr')].filter(r => !/No items added/.test(r.textContent)).length === 1`, 'the item row');
    assert.deepEqual([await val('qs-customer-name'), await val('qs-mobile-number'), await val('qs-address')], ['Ram Lal', '98765 43210', 'Shop 4, Main Road'], 'adding an item keeps the details');
    await focus('qs-address'); await key('S', ['control']);
    await wait(`/print quick sale/i.test(document.body.innerText)`, 'Save to finish (Print button replaces Save)');
    let sales = qs();
    assert.equal(sales.length, 1); assert.deepEqual([sales[0].customer_name, sales[0].customer_mobile, sales[0].customer_address], ['Ram Lal', '98765 43210', 'Shop 4, Main Road']);
    assert.equal(sales[0].total, 100);
    ok('Ctrl+S from inside the address box saves; the three values are in the database; the screen is clean again (Print instead of Save)');

    // 5 ── editing one box makes the sale dirty again; saving updates it
    await focus('qs-address'); await key('End'); await type(' Pune');
    assert.ok((await buttons()).includes('Save & Confirm'), 'editing the address enables Save');
    await key('S', ['control']); await wait(`/print quick sale/i.test(document.body.innerText)`, 'second save');
    assert.equal(qs()[0].customer_address, 'Shop 4, Main Road Pune'); assert.equal(qs().length, 1, 'updated, not duplicated');
    ok('editing a customer box enables Save; saving updates the same quick sale');

    // 6 ── clearing a box really clears it
    await focus('qs-mobile-number'); await js(`document.getElementById('qs-mobile-number').select()`); await key('Backspace');
    assert.ok((await buttons()).includes('Save & Confirm'));
    await key('S', ['control']); await wait(`/print quick sale/i.test(document.body.innerText)`, 'third save');
    assert.equal(qs()[0].customer_mobile, '');
    ok('emptying the mobile box and saving stores an empty mobile');

    // 7 ── the PDF built from the screen carries the details (the stub printer records what the app would print)
    await js(`[...document.querySelectorAll('button')].find(b => /Print Quick Sale/.test(b.textContent)).click()`);
    await wait(`[...document.querySelectorAll('button')].some(b => /^Print$/.test(b.textContent.trim()))`, 'the print dialog');
    await js(`[...document.querySelectorAll('button')].find(b => /^Print$/.test(b.textContent.trim())).click()`);
    await wait(`true`, 'tick'); for (let i = 0; i < 40 && printed.length === 0; i++) await sleep(100);
    assert.equal(printed.length, 1, 'the print job reached the (stub) printer');
    const pdf = Buffer.from(printed[0].pdfBase64, 'base64').toString('latin1');
    const runs = [...pdf.matchAll(/\((.*?)\) Tj/g)].map((m) => m[1]);
    assert.ok(runs.includes('BILL TO'), 'BILL TO printed'); assert.ok(runs.includes('Ram Lal'), 'name printed');
    assert.ok(runs.some((t) => t.includes('Shop 4, Main Road Pune')), 'address printed');
    assert.ok(!runs.some((t) => t.startsWith('Mobile:')), 'the cleared mobile is not printed');
    ok('Print sends a PDF with BILL TO, the name and the saved address — and no Mobile line, because it was cleared');

    // 8 ── list: found by name, row opens the sale with the details
    await js(`window.__router.navigate('/quick-sales/list')`); await wait(`[...document.querySelectorAll('tbody tr')].some(r => !/no quick sales found/i.test(r.textContent))`, 'the list');
    await js(`document.querySelector('input[aria-label="Search quick sales"]').focus()`); await type('ram'); await sleep(700);
    assert.equal(await rows(), 1, 'search by name finds the sale');
    await js(`document.querySelector('input[aria-label="Search quick sales"]').select()`); await key('Backspace'); await type('zzzz'); await sleep(700);
    assert.match(await text(), /no quick sales found/i);
    await js(`document.querySelector('input[aria-label="Search quick sales"]').select()`); await key('Backspace'); await type('pune'); await sleep(700);
    assert.equal(await rows(), 1, 'search by address finds the sale');
    await js(`document.querySelector('tbody tr').click()`);
    await wait(`!!document.getElementById('qs-address') && document.getElementById('qs-address').value !== ''`, 'the saved sale to open');
    assert.deepEqual([await val('qs-customer-name'), await val('qs-mobile-number'), await val('qs-address')], ['Ram Lal', '', 'Shop 4, Main Road Pune']);
    assert.ok(!(await buttons()).includes('Save & Confirm'), 'a freshly opened sale is not dirty');
    ok('the list search finds the sale by name and by address; opening it shows the saved details and is not "dirty"');

    // 9 ── a new sale starts with empty boxes (no leftovers from the previous one)
    await js(`window.__router.navigate('/quick-sales/create')`); await wait(`!!document.getElementById('qs-customer-name')`, 'new sale page');
    await sleep(400);
    assert.deepEqual([await val('qs-customer-name'), await val('qs-mobile-number'), await val('qs-address')], ['', '', '']);
    ok('a new quick sale starts with empty customer boxes');

    // 10 ── B2: opening a saved sale and saving it again (e.g. only to add a customer name) must NOT rename a typed product name
    db.prepare("INSERT INTO quick_sales (qs_id, qs_date, total, remark, qs_time) VALUES ('QS-900', '2026-12-01', 20, '', '10:00')").run();
    db.prepare("INSERT INTO quick_sale_items (qs_id, product_code, product_name, product_size, packing_type, quantity, selling_price, is_temporary) VALUES ('QS-900', 'brass-chandan-wati---plates-l-w-mix', 'Brass Chandan Wati - Plates L/W', 'Mix', 'Pc', 2, 10, 1)").run();
    await js(`window.__router.navigate('/quick-sales/QS-900')`);
    await wait(`document.body.innerText.includes('Brass Chandan Wati - Plates L/W')`, 'the saved sale with its hyphenated name');
    await focus('qs-customer-name'); await type('Ram Lal');
    await key('S', ['control']); await wait(`/print quick sale/i.test(document.body.innerText)`, 'the save');
    const item = db.prepare("SELECT product_name n FROM quick_sale_items WHERE qs_id = 'QS-900'").get();
    assert.equal(item.n, 'Brass Chandan Wati - Plates L/W', 'the typed name keeps its hyphen after open + save');
    assert.equal(db.prepare("SELECT customer_name n FROM quick_sales WHERE qs_id = 'QS-900'").get().n, 'Ram Lal');
    ok('open + save of an old quick sale keeps the typed product name exactly (hyphen included): "Brass Chandan Wati - Plates L/W"');

    console.log(`\nAll ${passed} checks passed.`);
    cleanup(0);
  } catch (e) { await fail(e); }
});

function cleanup(code) { try { db.close(); } catch { /* ignore */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ } app.exit(code); }
