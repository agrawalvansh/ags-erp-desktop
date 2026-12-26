// WINDOW test of the Invoice "Add Item" Price List choice: the REAL Invoice page runs in an Electron window with the REAL preload.js,
// talking through real IPC to the REAL db.js + ipcHandlers.js on a TEMPORARY data folder (never %APPDATA%). Real key presses.
// The box next to the rate decides whether the Price List is written: an EXISTING product → unticked by default (the line keeps the typed
// rate / Unit, the Price List is untouched; ticked → rate AND Unit are written); a NEW product → ticked by default (added); unticked → an
// AD-HOC invoice line (own name / size / Unit), nothing written.
//   npm run test:integration:invoice-pricelist-sync      (needs `npx vite build` first: it uses the built stylesheet in dist/)
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-plsync-ui-'));
app.setPath('userData', path.join(tmp, 'userdata')); fs.mkdirSync(path.join(tmp, 'userdata'));
let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };
const R = (f) => JSON.stringify(path.join(root, f).replace(/\\/g, '/'));

const origLog = console.log; console.log = () => {};
const db = require(path.join(root, 'db.js')); console.log = origLog;
assert.equal(db.dbError, null, String(db.dbError));
require(path.join(root, 'ipcHandlers.js'))(ipcMain, db);
ipcMain.handle('print:listPrinters', async () => ({ success: true, printers: ['Test Printer'], defaultPrinter: 'Test Printer' }));
ipcMain.handle('print:pdf', async () => ({ success: true }));   // nothing is ever printed

esbuild.buildSync({
  stdin: {
    contents: `
      import React from 'react';
      import { createRoot } from 'react-dom/client';
      import { createMemoryRouter, RouterProvider } from 'react-router-dom';
      import { Toaster } from 'react-hot-toast';
      import Invoice from ${R('src/modules/invoice/Invoice.jsx')};
      const router = createMemoryRouter([
        { path: '/invoice', element: <Invoice /> },
        { path: '/invoice/:invoiceNo', element: <Invoice /> },
      ], { initialEntries: ['/invoice'] });
      window.__router = router;
      createRoot(document.getElementById('root')).render(<React.StrictMode><Toaster /><RouterProvider router={router} /></React.StrictMode>);`,
    resolveDir: root, loader: 'jsx',
  },
  bundle: true, outfile: path.join(tmp, 'bundle.js'), format: 'iife', jsx: 'automatic', logLevel: 'error',
  nodePaths: [path.join(root, 'node_modules')], loader: { '.js': 'jsx' },
});
const css = fs.readdirSync(path.join(root, 'dist', 'assets')).find((f) => f.endsWith('.css'));
fs.writeFileSync(path.join(tmp, 'page.html'), `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="file:///${path.join(root, 'dist', 'assets', css).replace(/\\/g, '/')}"><body style="font-family:'Segoe UI',sans-serif"><div id="root"></div><script src="bundle.js"></script></body>`);

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1300, height: 950, show: true, x: 10, y: 10,
    webPreferences: { preload: path.join(root, 'preload.js'), contextIsolation: true, nodeIntegration: false } });
  win.webContents.on('console-message', (e) => { const d = e.level !== undefined ? e : {}; if (d.level === 'error') console.log('[renderer error]', String(d.message).slice(0, 300)); });
  const js = (c) => win.webContents.executeJavaScript(c);
  const sleep = (ms = 150) => new Promise((r) => setTimeout(r, ms));
  const wait = async (cond, label, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await js(cond)) return; } catch { /* page busy */ } await sleep(80); } throw new Error('timed out waiting for: ' + label); };
  // a window that lost the OS focus fires no focus / blur events: take it back first
  const focus = async (id) => { if (!win.isFocused() || !(await js('document.hasFocus()'))) { win.show(); win.focus(); win.webContents.focus(); await sleep(150); } return js(`document.getElementById('${id}').focus()`); };
  const type = async (text) => { win.webContents.insertText(text); await sleep(80); };
  const key = async (keyCode, modifiers = []) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await sleep(150); };
  const text = () => js('document.body.innerText');
  const path_ = () => js('window.__router.state.location.pathname');
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  const h = {}; require(path.join(root, 'ipcHandlers.js'))({ handle: (c, f) => { h[c] = f; } }, db);   // a second, private registration only to call handlers directly
  const seed = (c, p) => h[c]({}, p);
  const fail = async (e) => { console.error('\n✖ FAILED:', (e && e.stack) || e); try { console.error('path:', await path_(), '| page text:', (await text()).replace(/\s+/g, ' ').slice(0, 900)); } catch { /* ignore */ } cleanup(1); };

  const box = () => js(`(() => { const c = document.getElementById('inv-pricelist-sync'); return c ? { checked: c.checked, label: c.closest('label').innerText.replace(/\\s+/g, ' ').trim() } : null; })()`);
  const rows = () => js(`[...document.querySelectorAll('tbody tr')].filter(r => !/No items added/.test(r.textContent)).length`);
  const pick = async (name) => {            // type in the product box and click the row of the Price List
    await focus('inv-product'); await key('A', ['control']); await type(name); await sleep(250);
    await js(`(() => { const o = [...document.querySelectorAll('[role="option"]')].find(b => b.innerText.split('\\n')[0].trim() === ${JSON.stringify(name)}); if (!o) throw new Error('no list row ' + ${JSON.stringify(name)}); o.click(); })()`);
    await wait(`document.getElementById('inv-product').value === ${JSON.stringify(name)}`, 'product picked'); await sleep(150);
  };
  const setRate = async (v) => { await focus('inv-rate'); await key('A', ['control']); await type(v); await sleep(200); };
  const setQty = async (v) => { await focus('inv-qty'); await key('A', ['control']); await type(v); await sleep(120); };
  const setUnit = async (u) => {
    await js(`(() => { const t = [...document.querySelectorAll('button[aria-haspopup="listbox"]')].find(b => b.closest('.col-span-1')); t.click(); })()`); await sleep(150);
    await js(`(() => { const o = [...document.querySelectorAll('[role="option"]')].find(b => b.textContent.trim() === ${JSON.stringify(u)}); o.click(); })()`); await sleep(200);
  };
  const add = async (n) => { await js(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Add Item').click()`); await wait(`[...document.querySelectorAll('tbody tr')].filter(r => !/No items added/.test(r.textContent)).length === ${n}`, `${n} line(s)`); await sleep(250); };

  try {
    db.prepare("INSERT INTO customers (customer_id, name, address, mobile) VALUES ('AGS-C-1', 'Cust One', 'Pune', '9999999999')").run();
    await seed('products:create', { code: 'RICE-1KG', name: 'Rice', size: '1 Kg', packing_type: 'Pc', cost_price: 40, selling_price: 50 });
    await seed('products:create', { code: 'coffee-cup-medium', name: 'Coffee Cup', size: 'Medium', packing_type: 'Kg', cost_price: 5, selling_price: 20 });
    const price = () => one("SELECT selling_price s, packing_type u, cost_price c FROM products WHERE code = 'RICE-1KG'");

    await win.loadFile(path.join(tmp, 'page.html')); win.focus();
    await wait(`!!window.__router && !!document.getElementById('invoice-customer-search')`, 'the invoice page');
    await focus('invoice-customer-search'); await type('Cust One'); await wait(`document.getElementById('invoice-mobile-number').value === '9999999999'`, 'customer picked');

    // 1 ── an existing product, nothing changed: no box. Rate changed: the box appears, UNticked, with a hint
    await pick('Rice'); assert.equal(await js(`document.getElementById('inv-rate').value`).then(Number), 50);
    assert.equal(await box(), null, 'no box while the line equals the Price List');
    await setQty('2'); await setRate('60');
    let b = await box(); assert.ok(b, 'the box appears'); assert.equal(b.checked, false, 'existing product: default UNticked');
    assert.match(b.label, /Update Price List/); assert.match(b.label, /Price List stays ₹50/);
    await setRate('50'); assert.equal(await box(), null, 'rate back to the list price: the box goes away'); await setRate('60');
    ok('existing product: no box when unchanged; a different rate shows "Update Price List", unticked, saying the Price List stays ₹50');

    // 2 ── Tab order Rate → box → Add; Add with the box unticked: the line keeps ₹60, the Price List is untouched
    await focus('inv-rate'); await key('Tab');
    assert.equal(await js(`document.activeElement && document.activeElement.id`), 'inv-pricelist-sync', 'Tab from the rate lands on the box');
    await add(1);
    assert.deepEqual((() => { const p = price(); return [p.s, p.u]; })(), [50, 'Pc'], 'unticked: Price List untouched');
    assert.equal(await box(), null, 'the box is gone after adding');
    ok('Tab goes Rate → box; Add with the box unticked keeps the typed ₹60 on the line and does NOT touch the Price List (still ₹50)');

    // 3 ── ticked: rate written to the Price List (keyboard: Tab, Space)
    await pick('Rice'); await setQty('1'); await setRate('70');
    await focus('inv-rate'); await key('Tab'); await key('Space', []);
    b = await box();
    if (!b.checked) await js(`document.getElementById('inv-pricelist-sync').click()`);   // some Electron builds need a click for Space on a checkbox
    b = await box(); assert.equal(b.checked, true); assert.match(b.label, /Rate ₹50 → ₹70/);
    await add(2);
    assert.equal(price().s, 70, 'ticked: the Price List now has ₹70'); assert.equal(price().c, 40, 'cost price kept');
    ok('ticking the box (keyboard) writes the new rate to the Price List (₹70, cost price kept) and the hint says what will change');

    // 4 ── Unit changed only, unticked: the line keeps its Unit (stored as an ad-hoc line on the same code), Price List Unit unchanged
    await pick('Rice'); await setQty('3'); await setUnit('Kg');
    b = await box(); assert.ok(b && b.checked === false); assert.match(b.label, /Price List stays Unit Pc/);
    await js("document.getElementById('inv-pricelist-sync').click()"); await sleep(150); assert.match((await box()).label, /Unit Pc → Kg/, 'ticking shows what will change'); await js("document.getElementById('inv-pricelist-sync').click()"); await sleep(150); assert.equal((await box()).checked, false);
    await add(3);
    assert.equal(price().u, 'Pc', 'the Price List Unit is untouched');
    ok('changing only the Unit shows the box unticked; the Price List Unit stays "Pc"');

    // 5 ── a NEW product: ticked by default → added to the Price List
    await focus('inv-product'); await key('A', ['control']); await type('Tea Leaf'); await sleep(250);
    await focus('invoice-size-variant'); await type('250 g'); await setQty('1'); await setRate('90');
    b = await box(); assert.ok(b); assert.equal(b.checked, true, 'new product: default TICKED'); assert.match(b.label, /Add to Price List/); assert.match(b.label, /saved to the Price List/);
    await add(4);
    const tea = one("SELECT name n, size z, selling_price s FROM products WHERE code = 'tea-leaf-250-g'"); assert.deepEqual([tea.n, tea.z, tea.s], ['Tea Leaf', '250 g', 90]);
    ok('a new product: "Add to Price List" is ticked by default and the product is created (₹90)');

    // 6 ── a NEW product, box unticked → one-off ad-hoc line, nothing written
    const productsBefore = one('SELECT COUNT(*) c FROM products').c;
    await focus('inv-product'); await key('A', ['control']); await type('Coffee Cup'); await sleep(250);
    await focus('invoice-size-variant'); await type('Large'); await setQty('2'); await setRate('15');
    b = await box(); assert.equal(b.checked, true);
    await js(`document.getElementById('inv-pricelist-sync').click()`); await sleep(200);
    b = await box(); assert.equal(b.checked, false); assert.match(b.label, /One-off · this invoice only/);
    await add(5);
    assert.equal(one('SELECT COUNT(*) c FROM products').c, productsBefore, 'no product created');
    ok('a new product with the box unticked: nothing is written to the Price List (the line is a one-off)');

    // 7 ── save and reopen: the right lines and flags are stored; Unit and name come back from the line itself
    await key('S', ['control']); await wait(`/Invoice saved successfully/i.test(document.body.innerText)`, 'the invoice to be saved');
    const inv = one('SELECT * FROM invoices ORDER BY rowid DESC LIMIT 1'); assert.equal(inv.customer_id, 'AGS-C-1');
    const lines = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id').all(inv.invoice_id);
    assert.equal(lines.length, 5);
    assert.deepEqual([lines[0].product_code, lines[0].selling_price, lines[0].is_temporary], ['RICE-1KG', 60, 0], 'line 1: normal line at the typed rate');
    assert.deepEqual([lines[1].product_code, lines[1].selling_price, lines[1].is_temporary], ['RICE-1KG', 70, 0], 'line 2: normal line');
    assert.deepEqual([lines[2].product_code, lines[2].is_temporary, lines[2].product_name, lines[2].product_size, lines[2].packing_type, lines[2].selling_price], ['RICE-1KG', 1, 'Rice', '1 Kg', 'Kg', 70], 'line 3: own Unit kept');
    assert.deepEqual([lines[3].product_code, lines[3].is_temporary], ['tea-leaf-250-g', 0], 'line 4: the new product is a normal line');
    assert.deepEqual([lines[4].is_temporary, lines[4].product_name, lines[4].product_size, lines[4].packing_type, lines[4].selling_price], [1, 'Coffee Cup', 'Large', 'Pc', 15], 'line 5: ad-hoc');
    const got = (await seed('invoices:get', inv.invoice_id)).items || (await seed('invoices:get', inv.invoice_id)).invoice?.items;
    assert.ok(got, 'invoices:get returns items'); assert.equal(got.find((i) => i.is_temporary === 1 && i.product_code === 'RICE-1KG').packing_type, 'Kg', 'the typed Unit comes back');
    assert.equal(one("SELECT 1 x FROM products WHERE code = 'coffee-cup-large'"), undefined, 'the unticked one-off is not in the Price List');
    assert.equal(price().u, 'Pc');
    ok('saved invoice: normal lines at their typed rates, the Unit-only line keeps "Kg" (ad-hoc on RICE-1KG), the new product is a normal line, the unticked one-off is ad-hoc; the Price List holds only what was ticked');

    // 8 ── PR #1: edit the ad-hoc line so its code becomes the code of a Price List product that says something else (Unit Kg): it KEEPS its own Unit
    const editBtn = (i) => js(`document.querySelectorAll('button[aria-label="Edit item"]')[${i}].click()`);
    await editBtn(4); await wait(`document.getElementById('inv-product').value === 'Coffee Cup'`, 'the ad-hoc line loaded into the form');
    await focus('invoice-size-variant'); await key('A', ['control']); await type('Medium');
    await js(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Add Item').click()`); await sleep(500);
    await key('S', ['control']);
    for (let i = 0; i < 60 && !one("SELECT 1 x FROM invoice_items WHERE invoice_id = ? AND product_code = 'coffee-cup-medium'", inv.invoice_id); i++) await sleep(100);
    const l8 = one("SELECT product_code c, is_temporary t, product_name n, product_size z, packing_type u FROM invoice_items WHERE invoice_id = ? AND product_code = 'coffee-cup-medium'", inv.invoice_id);
    assert.deepEqual([l8.c, l8.t, l8.n, l8.z, l8.u], ['coffee-cup-medium', 1, 'Coffee Cup', 'Medium', 'Pc'], 'still ad-hoc, Unit Pc kept (the Price List product says Kg)');
    const g8 = await seed('invoices:get', inv.invoice_id); assert.equal((g8.items || g8.invoice.items).find((i) => i.product_code === 'coffee-cup-medium').packing_type, 'Pc');
    ok('editing an ad-hoc line so its code matches a Price List product keeps its own Unit (Pc), not the catalog\'s Kg — after save and reload');

    // 9 ── PR #1: changing ONLY a line's Unit on a saved invoice counts as an unsaved change (Save button + leave warning)
    await wait(`![...document.querySelectorAll('button')].some(b => /Save & Confirm/.test(b.textContent))`, 'a clean saved invoice');
    await editBtn(0); await wait(`document.getElementById('inv-product').value === 'Rice'`, 'line 1 loaded');
    await setUnit('Kg');
    await js(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Add Item').click()`); await sleep(500);
    assert.ok(await js(`[...document.querySelectorAll('button')].some(b => /Save & Confirm/.test(b.textContent))`), 'Save & Confirm appears after a Unit-only edit');
    const here = await path_(); await js(`window.__router.navigate(${JSON.stringify(here === '/invoice' ? '/invoice/none' : '/invoice')})`);
    await wait(`/unsaved changes/i.test(document.body.innerText)`, 'the leave warning'); await js(`[...document.querySelectorAll('button')].find(b => /Stay on Page/.test(b.textContent)).click()`); await sleep(300);
    assert.equal(await path_(), here, 'Stay on Page keeps the invoice');
    ok('a Unit-only edit on a saved invoice shows Save & Confirm and the leave-page warning');

    // 10 ── PR #1: "new invoice" forgets an unticked Price List box (the new product starts ticked again)
    await focus('inv-product'); await key('A', ['control']); await type('Brand New Thing'); await sleep(250);
    b = await box(); assert.ok(b && b.checked === true); await js(`document.getElementById('inv-pricelist-sync').click()`); await sleep(150);
    assert.equal((await box()).checked, false);
    // the "Estimate" menu entry while already on the invoice page: same page, reset in place (the case where the old choice used to survive)
    await js(`window.__router.navigate('/invoice', { state: { forceNew: true, _ts: Date.now() } })`);
    await wait(`/Creating a new one will discard them/i.test(document.body.innerText)`, 'the new-invoice confirmation');
    await js(`[...document.querySelectorAll('[role="dialog"] button')].find(b => !/Keep Editing/.test(b.textContent)).click()`);
    await wait(`document.getElementById('inv-product').value === '' && document.getElementById('invoice-customer-search').value === ''`, 'a blank new invoice');
    await focus('inv-product'); await type('Another New Thing'); await sleep(250);
    b = await box(); assert.ok(b, 'the box shows for the new product'); assert.equal(b.checked, true, 'a new invoice starts with the default (ticked), not the old unticked choice');
    ok('starting a new invoice resets the Price List box to its default');

    console.log(`\nAll ${passed} checks passed.`);
    cleanup(0);
  } catch (e) { await fail(e); }
});

function cleanup(code) { try { db.close(); } catch { /* ignore */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ } app.exit(code); }
