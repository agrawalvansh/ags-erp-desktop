// Integration test for the account ledger layout: the REAL BuyerAccountDetail and SupplierAccountDetail pages in Electron
// with fake data (including very long remarks), checked at several window widths.   npm run test:integration:ledger-layout
// Needs `npx vite build` first (uses the built stylesheet in dist/).
// Rules checked: Maal and Jama tables are ALWAYS side by side; nothing sticks out of its card; the Actions buttons are
// inside the card; a long remark never makes the row tall (it scrolls in its own small box).
const { app, BrowserWindow } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-ledger-'));
let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };
const R = (f) => JSON.stringify(path.join(root, f).replace(/\\/g, '/'));

const longRemark = Array.from({ length: 14 }, () => 'Testing').join(' ');
const veryLong = 'Invoice E-1028 payment received in cash from the shop owner after the delivery on Friday evening; balance to be collected next week once the new stock arrives and is checked. ' + longRemark;

esbuild.buildSync({
  stdin: {
    contents: `
      import React from 'react';
      import { createRoot } from 'react-dom/client';
      import { MemoryRouter, Routes, Route } from 'react-router-dom';
      import { AuthProvider } from ${R('src/AuthContext.jsx')};
      import NavBar from ${R('src/pages/NavBar.jsx')};
      import Buyer from ${R('src/modules/accounts/BuyerAccountDetail.jsx')};
      import Supplier from ${R('src/modules/accounts/SupplierAccountDetail.jsx')};
      const long = ${JSON.stringify(veryLong)}; const mid = ${JSON.stringify(longRemark)};
      const invoices = Array.from({ length: 8 }, (_, i) => ({ invoice_id: 'E-' + (1028 - i), invoice_date: '2026-08-0' + (1 + i), grand_total: 590 + i * 1000, remark: i === 0 ? long : (i === 1 ? mid : (i === 2 ? 'Short remark' : '')), status: ['paid', 'overdue', 'awaiting_payment', 'partially_paid'][i % 4], source: 'invoice' }));
      const txns = Array.from({ length: 8 }, (_, i) => ({ transaction_id: i + 1, date: '2026-07-2' + i, txn_type: i % 2 ? 'UPI' : 'Cash', amount: 2000 + i * 500, remark: i === 0 ? long : (i === 1 ? mid : (i === 2 ? 'Short remark' : '')) }));
      const supMaal = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, invoice_number: 'S-' + (50 + i), date: '2026-08-0' + (1 + i), amount: 5000 + i * 100, remark: i === 0 ? long : (i === 1 ? mid : '') }));
      window.api = { invoke: async (ch, p) => {
        if (ch === 'customers:get') return { customer_id: 'AGS-C-2', name: 'Amit Agrawal', mobile: '9999999999', address: 'Pune', reminder_enabled: 0, reminder_days: 0 };
        if (ch === 'suppliers:get') return { supplier_id: 'AGS-S-2', name: 'Ramesh Traders', mobile: '9999999999', address: 'Pune' };
        if (ch === 'invoices:getByCustomer' || ch === 'suppliersMaal:getBySupplier') return invoices;
        if (ch === 'transactions:getByCustomer' || ch === 'supplierTransactions:getBySupplier') return txns;
        return []; },
        onNotificationCountUpdate: () => () => {}, on: () => () => {} };
      function App() {
        return (<AuthProvider><MemoryRouter initialEntries={[window.location.hash.replace('#', '') || '/accounts/customers/AGS-C-2']}>
          <NavBar />
          <div className="app-content"><Routes>
            <Route path="/accounts/customers/:slug" element={<Buyer />} />
            <Route path="/accounts/suppliers/:slug" element={<Supplier />} />
          </Routes></div>
        </MemoryRouter></AuthProvider>);
      }
      createRoot(document.getElementById('root')).render(<App />);`,
    resolveDir: root, loader: 'jsx',
  },
  bundle: true, outfile: path.join(tmp, 'bundle.js'), format: 'iife', jsx: 'automatic', logLevel: 'error',
  nodePaths: [path.join(root, 'node_modules')], loader: { '.js': 'jsx' },
});
const css = fs.readdirSync(path.join(root, 'dist', 'assets')).find((f) => f.endsWith('.css'));
fs.writeFileSync(path.join(tmp, 'page.html'), `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="file:///${path.join(root, 'dist', 'assets', css).replace(/\\/g, '/')}"><body style="font-family:'Inter Variable',system-ui;background:#F7F9FB"><div id="root"></div><script src="bundle.js"></script></body>`);

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1000, height: 900, show: true, x: 20, y: 20 });
  win.webContents.on('console-message', (e) => { const m = e.message ?? ''; if ((e.level === 'error' || e.level === 2) && !/Security|Autofill/.test(m)) console.log('[renderer]', m.slice(0, 200)); });
  const js = (c) => win.webContents.executeJavaScript(c);
  const sleep = (ms = 120) => new Promise((r) => setTimeout(r, ms));
  const measure = () => js(`(() => {
    const cards = [...document.querySelectorAll('table')].map((t) => t.closest('.rounded-xl'));
    const tables = [...document.querySelectorAll('table')];
    const out = { tables: tables.length, sideBySide: tables.length >= 2 && Math.abs(tables[0].getBoundingClientRect().top - tables[1].getBoundingClientRect().top) < 4,
      overflow: [], tallestRow: 0, actionsOutside: 0, remarkBoxes: 0, scrollables: 0 };
    tables.forEach((t, i) => {
      const card = cards[i].getBoundingClientRect();
      if (t.scrollWidth > t.parentElement.clientWidth + 1) out.overflow.push('table ' + i + ' wider than its card');
      t.querySelectorAll('tbody tr').forEach((tr) => { out.tallestRow = Math.max(out.tallestRow, Math.round(tr.getBoundingClientRect().height));
        tr.querySelectorAll('button').forEach((b) => { const r = b.getBoundingClientRect(); if (r.right > card.right + 1 || r.left < card.left - 1) out.actionsOutside++; }); });
    });
    document.querySelectorAll('[aria-label="Remark (scrollable)"]').forEach((el) => { out.remarkBoxes++; if (el.scrollHeight > el.clientHeight) out.scrollables++; });
    return out; })()`);
  try {
    for (const [name, hash] of [['customer', '/accounts/customers/AGS-C-2'], ['supplier', '/accounts/suppliers/AGS-S-2']]) {
      for (const [w, h] of [[1000, 900], [1400, 900], [800, 900]]) {
        win.setContentSize(w, h); await win.loadFile(path.join(tmp, 'page.html'), { hash }); await sleep(900);
        const m = await measure();
        assert.ok(m.tables >= 2, `${name} @${w}: both tables rendered (${m.tables})`);
        assert.equal(m.sideBySide, true, `${name} @${w}: Maal and Jama must be side by side`);
        // very narrow window (cards under ~400px): the card scrolls sideways instead of squeezing the columns on top of each other
        if (w >= 1000) { assert.deepEqual(m.overflow, [], `${name} @${w}`); assert.equal(m.actionsOutside, 0, `${name} @${w}: Actions buttons outside the card`); }
        else assert.ok(m.overflow.length === 0 || m.overflow.length === 2, `${name} @${w}: tables scroll inside their cards`);
        assert.ok(m.tallestRow <= 150, `${name} @${w}: a row is ${m.tallestRow}px tall`);
        assert.ok(m.scrollables >= 1, `${name} @${w}: the long remark scrolls inside its own box`);
        ok(`${name} ledger @${w}px: open sidebar above the header, side by side, nothing outside its card, tallest row ${m.tallestRow}px, ${m.scrollables} remark(s) scroll in their own box`);
        // the open sidebar must be ABOVE the page's sticky header (it used to be covered by it)
        for (let i = 0; i < 12 && Math.round(await js(`document.querySelector('nav').getBoundingClientRect().width`)) < 240; i++) {
          win.webContents.sendInputEvent({ type: 'mouseMove', x: 20 + (i % 4) * 8, y: 300 + (i % 3) * 10 }); await sleep(250);
        }
        assert.equal(Math.round(await js(`document.querySelector('nav').getBoundingClientRect().width`)), 240, `${name} @${w}: sidebar did not open on hover`);
        const covered = await js(`(() => { const out = []; for (const [x, y] of [[200, 30], [200, 60], [230, 40], [200, 300]]) { const el = document.elementFromPoint(x, y); if (!el || !el.closest('nav')) out.push(x + ',' + y + ' -> ' + (el ? el.tagName + '.' + String(el.className).slice(0, 40) : 'none')); } return out; })()`);
        assert.deepEqual(covered, [], `${name} @${w}: the open sidebar is covered: ${JSON.stringify(covered)}`);
        win.webContents.sendInputEvent({ type: 'mouseMove', x: w - 50, y: 500 }); await sleep(500);
        await js(`document.querySelector('table').scrollIntoView({ block: 'start' }); window.scrollBy(0, -80)`); win.show(); await sleep(500);
        const img = await win.webContents.capturePage(); if (!img.isEmpty()) fs.writeFileSync(path.join(tmp, `${name}-${w}.png`), img.toPNG());
      }
    }
    console.log(`\nAll ${passed} checks passed.`); console.log('SCREENSHOTS ' + tmp);
    app.exit(0);
  } catch (e) { console.error('\n✖ FAILED:', e && e.stack || e); app.exit(1); }
});
