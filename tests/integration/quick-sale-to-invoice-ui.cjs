// WINDOW test of "Convert Quick Sale to Invoice" (2.8.0): the REAL Quick Sale and Invoice pages run in an Electron window with the REAL
// preload.js, talking through real IPC to the REAL db.js + ipcHandlers.js on a TEMPORARY data folder (never %APPDATA%). Real key presses.
// THE PRICE LIST IS NEVER TOUCHED by a conversion: a hand-typed item stays on the invoice as an AD-HOC line (own name / size / packing, quick-sale rate).
// It also verifies the EXISTING customer flow (pick an existing customer / "Customer Not Found" -> Add New Customer) with copied lines.
//   npm run test:integration:quick-sale-to-invoice      (needs `npx vite build` first: it uses the built stylesheet in dist/)
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-qs2inv-ui-'));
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
      import CreateQuickSale from ${R('src/modules/quick-sales/CreateQuickSales.jsx')};
      import ListQuickSales from ${R('src/modules/quick-sales/ListQuickSales.jsx')};
      import Invoice from ${R('src/modules/invoice/Invoice.jsx')};
      const router = createMemoryRouter([
        { path: '/quick-sales/create', element: <CreateQuickSale /> },
        { path: '/quick-sales/list', element: <ListQuickSales /> },
        { path: '/quick-sales/:qsId', element: <CreateQuickSale /> },
        { path: '/invoice', element: <Invoice /> },
        { path: '/invoice/:invoiceNo', element: <Invoice /> },
      ], { initialEntries: ['/quick-sales/create'] });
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
  // a window that lost the OS focus (the person using the PC while the test runs) fires no focus / blur events: take it back first
  const focus = async (id) => { if (!win.isFocused() || !(await js('document.hasFocus()'))) { win.show(); win.focus(); win.webContents.focus(); await sleep(150); } return js(`document.getElementById('${id}').focus()`); };
  const type = async (text) => { win.webContents.insertText(text); await sleep(80); };
  const key = async (keyCode, modifiers = []) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await sleep(150); };
  const text = () => js('document.body.innerText');
  const path_ = () => js('window.__router.state.location.pathname');
  const buttons = () => js(`[...document.querySelectorAll('button')].map(b => b.textContent.trim()).filter(Boolean)`);
  const clickButton = (label) => js(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === ${JSON.stringify(label)}); if (!b) throw new Error('no button ' + ${JSON.stringify(label)}); b.click(); })()`);
  const go = (p) => js(`window.__router.navigate(${JSON.stringify(p)})`);
  const lineRows = () => js(`[...document.querySelectorAll('tbody tr')].filter(r => !/No items added/.test(r.textContent)).length`);
  const val = (id) => js(`document.getElementById('${id}').value`);
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  const h = {}; require(path.join(root, 'ipcHandlers.js'))({ handle: (c, f) => { h[c] = f; } }, db);   // a second, private registration only to call handlers directly for seeding
  const seed = (c, p) => h[c]({}, p);
  const fail = async (e) => { console.error('\n✖ FAILED:', (e && e.stack) || e); try { console.error('path:', await path_(), '| page text:', (await text()).replace(/\s+/g, ' ').slice(0, 900)); } catch { /* ignore */ } cleanup(1); };

  try {
    db.prepare("INSERT INTO customers (customer_id, name, address, mobile) VALUES ('AGS-C-1', 'Cust One', 'Pune', '9999999999')").run();
    await seed('products:create', { code: 'RICE-1KG', name: 'Rice', size: '1 Kg', packing_type: 'Pc', cost_price: 40, selling_price: 50 });
    const productsAtStart = one('SELECT COUNT(*) c FROM products').c;
    const mkQs = async (extra = {}) => (await seed('quickSales:create', { qs_date: '2026-12-01', qs_time: '10:00', remark: 'balance pending', customer_name: 'Ram Lal', customer_mobile: '9876543210', customer_address: 'Shop 4', ...extra, items: extra.items || [
      { product_code: 'RICE-1KG', product_name: 'Rice', product_size: '1 Kg', packing_type: 'Pc', quantity: 2, selling_price: 55, is_temporary: 0 },
      { product_code: 'soap-100-g', product_name: 'Soap', product_size: '100 g', packing_type: 'Pc', quantity: 3, selling_price: 30, is_temporary: 1 }] })).qs_id;
    const qs1 = await mkQs();

    await win.loadFile(path.join(tmp, 'page.html')); win.focus();
    await wait(`!!window.__router`, 'the app');

    // 1 ── the button: only on a saved, clean quick sale
    await go(`/quick-sales/${qs1}`);
    await wait(`[...document.querySelectorAll('button')].some(b => /Print Quick Sale/.test(b.textContent))`, 'the saved quick sale');
    let b = await buttons(); assert.ok(b.includes('Convert to Invoice') && b.includes('Print Quick Sale') && b.includes('Delete Quick Sale'));
    await focus('qs-address'); await key('End'); await type(' x');
    b = await buttons(); assert.ok(b.includes('Save & Confirm') && !b.includes('Convert to Invoice'), 'not offered while there are unsaved changes');
    await key('Backspace'); await key('Backspace'); await sleep(200);
    assert.ok((await buttons()).includes('Convert to Invoice'), 'offered again when clean');
    await go('/quick-sales/create'); await sleep(300);
    assert.ok(!(await buttons()).includes('Convert to Invoice'), 'not on a new, unsaved quick sale');
    await go(`/quick-sales/${qs1}`); await wait(`[...document.querySelectorAll('button')].some(b => /Convert to Invoice/.test(b.textContent))`, 'saved quick sale again');
    ok('"Convert to Invoice" is offered only for a saved, unchanged quick sale (next to Print)');

    // 2 ── the popup: says what happens; Escape / Cancel change nothing
    await clickButton('Convert to Invoice');
    await wait(`!!document.querySelector('[role="dialog"]')`, 'the popup');
    const dlg = (await js(`document.querySelector('[role="dialog"]').innerText`)).replace(/\s+/g, ' ');
    assert.match(dlg, /Convert to Invoice\?/i); assert.ok(dlg.includes(qs1) && dlg.includes('2 items'), dlg);
    assert.match(dlg, /are copied to a new invoice/i); assert.ok(!/not copied|deleted automatically|Price List/i.test(dlg), 'the popup is short: no explanatory paragraphs: ' + dlg);
    await key('Escape'); await sleep(250);
    assert.equal(await js(`!!document.querySelector('[role="dialog"]')`), false); assert.equal(await path_(), `/quick-sales/${qs1}`);
    await clickButton('Convert to Invoice'); await wait(`!!document.querySelector('[role="dialog"]')`, 'popup again'); await clickButton('Cancel'); await sleep(250);
    assert.equal(await js(`!!document.querySelector('[role="dialog"]')`), false); assert.equal(await path_(), `/quick-sales/${qs1}`);
    assert.ok(one('SELECT 1 x FROM quick_sales WHERE qs_id = ?', qs1)); assert.equal(one('SELECT COUNT(*) c FROM invoices').c, 0);
    ok('the popup says how many items are copied to a new invoice (no further text); Escape and Cancel change nothing');

    // 3 ── Convert: the lines arrive, the customer stays empty
    await clickButton('Convert to Invoice'); await wait(`!!document.querySelector('[role="dialog"]')`, 'popup'); await clickButton('Convert');
    await wait(`window.__router.state.location.pathname === '/invoice' && document.body.innerText.includes('Items copied from') && [...document.querySelectorAll('tbody tr')].filter(r => !/No items added/.test(r.textContent)).length === 2`, 'two copied lines');
    const t = await text();
    assert.ok(/Rice/.test(t) && /Soap/.test(t)); assert.ok(t.includes(`Items copied from ${qs1}`), 'info bar');
    assert.deepEqual([await val('invoice-customer-search'), await val('invoice-mobile-number'), await val('invoice-shipping-address')], ['', '', ''], 'customer details are NOT copied');
    assert.match(t, /Select a customer first to add items/); assert.ok(await js(`[...document.querySelectorAll('textarea,input')].some(e => e.value === 'balance pending')`), 'remark copied');
    assert.ok(!t.includes('Ram Lal') && !t.includes('9876543210'), 'the customer typed on the quick sale is not shown anywhere');
    const st = await js(`JSON.stringify(window.__router.state.location.state)`); assert.ok(!/fromQuickSale/.test(String(st)), 'navigation state is cleared: ' + st);
    assert.equal(one('SELECT COUNT(*) c FROM invoices').c, 0); assert.equal(one("SELECT 1 x FROM products WHERE code = 'soap-100-g'"), undefined, 'no product is created before saving');
    assert.ok(one('SELECT 1 x FROM quick_sales WHERE qs_id = ?', qs1), 'the quick sale still exists until the invoice is saved');
    ok('Convert: the two lines and the remark arrive on a new invoice, the customer boxes are empty (even though the quick sale had a customer), nothing is created yet, the quick sale is still there');

    // 4 ── no customer yet: Save explains; leaving asks first
    await clickButton('Save & Confirm'); await wait(`/select a valid customer/i.test(document.body.innerText)`, 'the "select a customer" message');
    assert.equal(one('SELECT COUNT(*) c FROM invoices').c, 0);
    await go('/quick-sales/list'); await wait(`/unsaved changes/i.test(document.body.innerText)`, 'leave warning');
    await clickButton('Stay on Page'); await sleep(300);
    assert.equal(await path_(), '/invoice'); assert.equal(await lineRows(), 2);
    ok('without a customer Save says "select a customer"; leaving the page warns and Stay keeps the copied lines');

    // 5 ── pick an existing customer, save with Ctrl+S
    await focus('invoice-customer-search'); await type('Cust One'); await sleep(300);
    await wait(`document.getElementById('invoice-mobile-number').value === '9999999999'`, 'customer picked');
    await key('S', ['control']);
    await wait(`/Invoice saved successfully/i.test(document.body.innerText)`, 'the invoice to be saved');
    const inv = one('SELECT * FROM invoices ORDER BY rowid DESC LIMIT 1');
    assert.equal(inv.customer_id, 'AGS-C-1'); assert.equal(inv.grand_total, 200); assert.equal(inv.status, 'awaiting_payment'); assert.equal(inv.remark, 'balance pending');
    assert.equal(db.prepare('SELECT COUNT(*) c FROM invoice_items WHERE invoice_id = ?').get(inv.invoice_id).c, 2);
    assert.equal(one('SELECT maal_amount a FROM customer_maal_account WHERE maal_invoice_no = ? AND customer_id = ?', inv.invoice_id, 'AGS-C-1').a, 200);
    const lines5 = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id').all(inv.invoice_id);
    assert.deepEqual([lines5[0].product_code, lines5[0].is_temporary, lines5[0].selling_price], ['RICE-1KG', 0, 55], 'the catalog line is a normal line at the quick-sale rate');
    assert.deepEqual([lines5[1].product_code, lines5[1].is_temporary, lines5[1].product_name, lines5[1].product_size, lines5[1].packing_type, lines5[1].selling_price], ['soap-100-g', 1, 'Soap', '100 g', 'Pc', 30], 'the hand-typed item is an ad-hoc line');
    assert.equal(one("SELECT 1 x FROM products WHERE code = 'soap-100-g'"), undefined, 'the hand-typed item is NOT added to the Price List');
    assert.equal(one('SELECT COUNT(*) c FROM products').c, productsAtStart, 'the Price List has exactly the products it had');
    const rice = one("SELECT selling_price s, name n FROM products WHERE code = 'RICE-1KG'"); assert.deepEqual([rice.s, rice.n], [50, 'Rice']);
    assert.equal(one('SELECT 1 x FROM quick_sales WHERE qs_id = ?', qs1), undefined, 'the quick sale is deleted'); assert.equal(one('SELECT 1 x FROM quick_sale_items WHERE qs_id = ?', qs1), undefined);
    await wait(`/was converted to this invoice and deleted/i.test(document.body.innerText) || !/Items copied from/.test(document.body.innerText)`, 'the page to settle');
    assert.ok(!(await text()).includes('Items copied from'), 'the info bar is gone after saving');
    assert.ok(/Soap/.test(await text()) && /Rice/.test(await text()), 'the saved invoice shows both lines (the ad-hoc one by its own name)');
    ok('existing customer + Ctrl+S: invoice, 2 lines (one normal at the quick-sale rate, one AD-HOC "Soap 100 g"), ledger row, awaiting payment; the Price List is untouched (no Soap, Rice still 50); the quick sale is deleted');

    // 6 ── editing the saved invoice works (the lines carry valid product codes)
    await js(`(() => { const t = [...document.querySelectorAll('textarea')].find(x => x.value.includes('balance pending')); t.focus(); t.setSelectionRange(t.value.length, t.value.length); })()`);
    await type(' x'); await sleep(250);
    assert.ok((await buttons()).includes('Save & Confirm'), 'editing the saved invoice makes it dirty');
    await key('S', ['control']);
    for (let i = 0; i < 50 && one('SELECT remark r FROM invoices WHERE invoice_id = ?', inv.invoice_id).r !== 'balance pending x'; i++) await sleep(100);
    assert.equal(one('SELECT remark r FROM invoices WHERE invoice_id = ?', inv.invoice_id).r, 'balance pending x');
    assert.equal(db.prepare('SELECT COUNT(*) c FROM invoice_items WHERE invoice_id = ?').get(inv.invoice_id).c, 2, 'the lines are still saved');
    assert.equal(one('SELECT COUNT(*) c FROM invoices').c, 1, 'updated, not duplicated');
    assert.equal(one("SELECT is_temporary t FROM invoice_items WHERE invoice_id = ? AND product_code = 'soap-100-g'", inv.invoice_id).t, 1, 'the update keeps the line ad-hoc');
    ok('after the conversion the saved invoice behaves like any other: the remark can be edited and saved, the ad-hoc line stays ad-hoc');

    // 6b ── edit the ad-hoc line on the saved invoice: change its Size on the real screen; it stays ad-hoc, follows the new size, and the Price List is still untouched
    await js(`(() => { const b = [...document.querySelectorAll('button[aria-label="Edit item"]')][1]; b.click(); })()`);
    await wait(`document.getElementById('inv-product').value === 'Soap'`, 'the ad-hoc line loaded into the form');
    assert.deepEqual([await val('inv-qty'), await val('inv-rate')], ['3', '30'], 'editing a line shows Qty and Rate as typed numbers, not 3.000 / 30.000');
    await focus('invoice-size-variant'); await key('A', ['control']); await type('110 g');
    await clickButton('Add Item'); await wait(`[...document.querySelectorAll('tbody tr')].some(r => /110 g/.test(r.textContent))`, 'the edited line');
    await key('S', ['control']);
    for (let i = 0; i < 50 && !one("SELECT 1 x FROM invoice_items WHERE invoice_id = ? AND product_size = '110 g'", inv.invoice_id); i++) await sleep(100);
    const l6 = one("SELECT * FROM invoice_items WHERE invoice_id = ? AND is_temporary = 1", inv.invoice_id);
    assert.deepEqual([l6.product_name, l6.product_size, l6.product_code, l6.selling_price], ['Soap', '110 g', 'soap-110-g', 30], 'size changed, code follows name + size, rate kept');
    assert.equal(one('SELECT COUNT(*) c FROM products').c, productsAtStart, 'editing an ad-hoc line writes nothing to the Price List');
    ok('editing the Size of an ad-hoc line on the real screen keeps it ad-hoc (own name, new size, matching code) — still no Price List entry');

    // 7 ── a NEW customer with the existing "Customer Not Found" flow; copied lines survive it
    await go('/quick-sales/list'); await sleep(500);
    const dirtyLeave = await js(`/unsaved changes/i.test(document.body.innerText)`);
    if (dirtyLeave) await clickButton('Leave Anyway');
    const qs2 = await mkQs({ items: [{ product_code: 'RICE-1KG', product_name: 'Rice', product_size: '1 Kg', packing_type: 'Pc', quantity: 4, selling_price: 50, is_temporary: 0 },
      { product_code: 'parle-g', product_name: 'Parle-G', product_size: '', packing_type: 'Pc', quantity: 1, selling_price: 10, is_temporary: 1 }] });
    await go(`/quick-sales/${qs2}`); await wait(`[...document.querySelectorAll('button')].some(b => /Convert to Invoice/.test(b.textContent))`, 'second quick sale');
    await clickButton('Convert to Invoice'); await wait(`!!document.querySelector('[role="dialog"]')`, 'popup'); await clickButton('Convert');
    await wait(`window.__router.state.location.pathname === '/invoice' && document.body.innerText.includes('Items copied from') && [...document.querySelectorAll('tbody tr')].filter(r => !/No items added/.test(r.textContent)).length === 2`, 'the copied lines');
    await focus('invoice-customer-search'); await type('Brand New Buyer'); await focus('invoice-mobile-number'); await sleep(700);
    await wait(`/Customer Not Found/i.test(document.body.innerText)`, 'the Customer Not Found popup');
    assert.equal(await lineRows(), 2, 'the copied lines are still there behind the popup');
    await clickButton('Add New Customer'); await wait(`/New customer .* created/i.test(document.body.innerText)`, 'the new customer');
    assert.equal(await lineRows(), 2, 'the copied lines survived creating the customer');
    await key('S', ['control']); await wait(`/Invoice saved successfully/i.test(document.body.innerText)`, 'the second invoice to be saved');
    const newCust = one("SELECT * FROM customers WHERE name = 'Brand New Buyer'"); assert.ok(newCust, 'customer created');
    const inv2 = one('SELECT * FROM invoices WHERE customer_id = ?', newCust.customer_id); assert.ok(inv2 && inv2.grand_total === 210);
    assert.equal(one("SELECT 1 x FROM products WHERE code = 'parle-g'"), undefined, 'not added to the Price List');
    const pg = one("SELECT product_name n, is_temporary t FROM invoice_items WHERE invoice_id = ? AND product_code = 'parle-g'", inv2.invoice_id);
    assert.deepEqual([pg.n, pg.t], ['Parle-G', 1], 'a hyphenated name is saved exactly as typed, not renamed to "Parle G"');
    assert.ok((await text()).includes('Parle-G'), 'and shown with its hyphen');
    assert.equal(one('SELECT 1 x FROM quick_sales WHERE qs_id = ?', qs2), undefined);
    ok('"Customer Not Found" → Add New Customer works with copied lines (they survive), the invoice is saved for the new customer with "Parle-G" as an ad-hoc line, the quick sale is deleted');

    // 8 ── abandon: leave without saving → the quick sale stays and can be converted again
    const qs3 = await mkQs({ items: [{ product_code: 'RICE-1KG', product_name: 'Rice', product_size: '1 Kg', packing_type: 'Pc', quantity: 1, selling_price: 50, is_temporary: 0 }] });
    await go(`/quick-sales/${qs3}`); await wait(`[...document.querySelectorAll('button')].some(b => /Convert to Invoice/.test(b.textContent))`, 'third quick sale');
    await clickButton('Convert to Invoice'); await wait(`!!document.querySelector('[role="dialog"]')`, 'popup'); await clickButton('Convert');
    await wait(`window.__router.state.location.pathname === '/invoice' && document.body.innerText.includes('Items copied from') && [...document.querySelectorAll('tbody tr')].filter(r => !/No items added/.test(r.textContent)).length === 1`, 'copied line');
    await go('/quick-sales/list'); await wait(`/unsaved changes/i.test(document.body.innerText)`, 'leave warning'); await clickButton('Leave Anyway');
    await wait(`window.__router.state.location.pathname === '/quick-sales/list'`, 'the list');
    assert.ok(one('SELECT 1 x FROM quick_sales WHERE qs_id = ?', qs3), 'the abandoned quick sale is still there');
    const invCountBefore = one('SELECT COUNT(*) c FROM invoices').c;
    await go(`/quick-sales/${qs3}`); await wait(`[...document.querySelectorAll('button')].some(b => /Convert to Invoice/.test(b.textContent))`, 'quick sale again');
    await clickButton('Convert to Invoice'); await wait(`!!document.querySelector('[role="dialog"]')`, 'popup'); await clickButton('Convert');
    await wait(`window.__router.state.location.pathname === '/invoice' && document.body.innerText.includes('Items copied from') && [...document.querySelectorAll('tbody tr')].filter(r => !/No items added/.test(r.textContent)).length === 1`, 'copied again');
    assert.equal(one('SELECT COUNT(*) c FROM invoices').c, invCountBefore);
    ok('leaving the invoice without saving keeps the quick sale (and no invoice exists); converting it again works');

    // 9 ── the owner's real flow: type a line, SAVE, press Convert on the SAME page (no reload) — the line is hand-typed "Rice 1 Kg", whose
    //      generated code differs from the Price List's RICE-1KG: it is NOT matched by name any more — it stays an ad-hoc line, the Price List is untouched,
    //      and the saved invoice stays editable
    await go('/quick-sales/create'); await sleep(400);
    if (await js(`/unsaved changes/i.test(document.body.innerText)`)) await clickButton('Leave Anyway');   // scenario 8 left copied lines on the invoice page
    await wait(`!!document.getElementById('qs-product')`, 'a new quick sale');
    await sleep(400);
    const productsBefore = one('SELECT COUNT(*) c FROM products').c;
    await focus('qs-product'); await type('Rice'); await focus('createquic-size-variant'); await type('1 Kg'); await focus('qs-qty'); await type('2'); await focus('qs-rate'); await type('60'); await key('Enter');
    await wait(`[...document.querySelectorAll('tbody tr')].filter(r => !/No items added/.test(r.textContent)).length === 1`, 'the typed line');
    await key('S', ['control']);
    await wait(`[...document.querySelectorAll('button')].some(b => /Convert to Invoice/.test(b.textContent))`, 'the saved quick sale to offer Convert (same page, no reload)');
    const qs4 = one('SELECT qs_id q FROM quick_sales ORDER BY rowid DESC LIMIT 1').q;
    const adhocLine = one('SELECT product_code c, is_temporary t FROM quick_sale_items WHERE qs_id = ?', qs4); assert.equal(adhocLine.t, 1); assert.notEqual(adhocLine.c, 'RICE-1KG', 'the quick-sale line really has its own generated code');
    await clickButton('Convert to Invoice'); await wait(`!!document.querySelector('[role="dialog"]')`, 'popup'); await clickButton('Convert');
    await wait(`window.__router.state.location.pathname === '/invoice' && document.body.innerText.includes('Items copied from') && [...document.querySelectorAll('tbody tr')].filter(r => !/No items added/.test(r.textContent)).length === 1`, 'the copied line');
    await focus('invoice-customer-search'); await type('Cust One'); await wait(`document.getElementById('invoice-mobile-number').value === '9999999999'`, 'customer picked');
    await key('S', ['control']); await wait(`!document.body.innerText.includes('Items copied from') && /E-[0-9]+/.test(document.body.innerText)`, 'the invoice to be saved');
    const inv4 = one('SELECT * FROM invoices WHERE customer_id = ? ORDER BY rowid DESC LIMIT 1', 'AGS-C-1');
    const l9 = one('SELECT product_code c, is_temporary t, product_name n, product_size z, selling_price r FROM invoice_items WHERE invoice_id = ?', inv4.invoice_id);
    assert.deepEqual([l9.c, l9.t, l9.n, l9.z, l9.r], [adhocLine.c, 1, 'Rice', '1 Kg', 60], 'kept as the ad-hoc line it was on the quick sale, at the quick-sale rate');
    assert.equal(one('SELECT COUNT(*) c FROM products').c, productsBefore, 'no product was created'); assert.equal(one("SELECT selling_price s FROM products WHERE code = 'RICE-1KG'").s, 50, 'the Price List price is untouched (the line was sold at 60)');
    assert.equal(inv4.grand_total, 120); assert.equal(one('SELECT 1 x FROM quick_sales WHERE qs_id = ?', qs4), undefined);
    await js(`(() => { const t = document.querySelector('textarea'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); })()`);
    await type('second save'); await sleep(250); await key('S', ['control']);
    for (let i = 0; i < 50 && one('SELECT remark r FROM invoices WHERE invoice_id = ?', inv4.invoice_id).r !== 'second save'; i++) await sleep(100);
    assert.equal(one('SELECT remark r FROM invoices WHERE invoice_id = ?', inv4.invoice_id).r, 'second save', 'the second save (an update) works');
    const l9b = one('SELECT product_code c, is_temporary t FROM invoice_items WHERE invoice_id = ?', inv4.invoice_id); assert.deepEqual([l9b.c, l9b.t], [adhocLine.c, 1], 'still ad-hoc after the second save');
    ok('real flow: type → Save → Convert on the same page; a hand-typed "Rice 1 Kg" stays an ad-hoc line (no match by name, Price List untouched), the invoice is saved and a second save (update) works');

    // 10 ── PR #1: an EMPTY Price List is not an unloaded one — a quick sale of only hand-typed items converts and saves
    await go('/quick-sales/list'); await sleep(400);
    if (await js(`/unsaved changes/i.test(document.body.innerText)`)) await clickButton('Leave Anyway');
    for (const p of db.prepare('SELECT code FROM products WHERE is_deleted = 0').all()) await seed('products:delete', p.code);
    assert.equal(one('SELECT COUNT(*) c FROM products WHERE is_deleted = 0').c, 0, 'the Price List is empty');
    const qs5 = await mkQs({ items: [{ product_code: 'tea-x', product_name: 'Tea X', product_size: '', packing_type: 'Pc', quantity: 2, selling_price: 40, is_temporary: 1 }] });
    await go(`/quick-sales/${qs5}`); await wait(`[...document.querySelectorAll('button')].some(b => /Convert to Invoice/.test(b.textContent))`, 'the quick sale');
    await clickButton('Convert to Invoice'); await wait(`!!document.querySelector('[role="dialog"]')`, 'popup'); await clickButton('Convert');
    await wait(`window.__router.state.location.pathname === '/invoice' && document.body.innerText.includes('Items copied from') && [...document.querySelectorAll('tbody tr')].filter(r => !/No items added/.test(r.textContent)).length === 1`, 'the copied line');
    await focus('invoice-customer-search'); await type('Cust One'); await wait(`document.getElementById('invoice-mobile-number').value === '9999999999'`, 'customer picked');
    await key('S', ['control']); await wait(`!document.body.innerText.includes('Items copied from') && !/not loaded yet/i.test(document.body.innerText) && /E-[0-9]+/.test(document.body.innerText)`, 'the invoice to be saved (no "not loaded yet")');
    const inv5 = one('SELECT * FROM invoices WHERE customer_id = ? ORDER BY rowid DESC LIMIT 1', 'AGS-C-1');
    const l10 = one('SELECT product_code c, is_temporary t, product_name n, selling_price r FROM invoice_items WHERE invoice_id = ?', inv5.invoice_id);
    assert.deepEqual([l10.c, l10.t, l10.n, l10.r], ['tea-x', 1, 'Tea X', 40]); assert.equal(inv5.grand_total, 80);
    assert.equal(one('SELECT 1 x FROM quick_sales WHERE qs_id = ?', qs5), undefined, 'the quick sale is deleted');
    assert.equal(one('SELECT COUNT(*) c FROM products WHERE is_deleted = 0').c, 0, 'the Price List is still empty');
    ok('with an EMPTY Price List a quick sale of only hand-typed items converts and saves as an ad-hoc line (no "not loaded yet" dead end)');

    console.log(`\nAll ${passed} checks passed.`);
    cleanup(0);
  } catch (e) { await fail(e); }
});

function cleanup(code) { try { db.close(); } catch { /* ignore */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ } app.exit(code); }
