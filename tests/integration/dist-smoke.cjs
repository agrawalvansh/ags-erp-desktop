// SMOKE TEST of the BUILT app (added with the dependency upgrade of Dec 2026): the REAL main.cjs, the REAL preload.js and the
// Vite-built dist/ run in Electron on a TEMPORARY data folder (never %APPDATA%). Every other window suite bundles the pages with esbuild
// itself, so this is the only test that proves the Vite build (and Electron + better-sqlite3 together) really work.
//   npx vite build && npm run test:integration:dist-smoke
// It checks: the bundle has no console.log / warn / debug / info calls (production strips them) · the login page renders · every module
// route renders (no blank page, no error page, no renderer error) · a real Quick Sale typed into the built page is calculated by the
// shared money code, saved through the real IPC + database, and reopens from its own URL.
const { app, BrowserWindow } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-dist-smoke-'));
app.setPath('userData', tmp);
let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };
const rendererErrors = [];

// capture renderer problems of every window
app.on('browser-window-created', (_e, win) => {
  win.webContents.on('console-message', (e) => {   // the event-object form (the multi-argument form is deprecated since Electron 35)
    if (e.level === 'error') rendererErrors.push(String(e.message).slice(0, 300));
  });
  win.webContents.on('render-process-gone', (_ev, d) => rendererErrors.push('render process gone: ' + (d && d.reason)));
  win.webContents.on('did-fail-load', (_ev, code, desc, url) => rendererErrors.push(`did-fail-load ${code} ${desc} ${url}`));
});

if (!fs.existsSync(path.join(root, 'dist', 'index.html'))) { console.error('✖ dist/ is missing: run `npx vite build` first'); process.exit(1); }
const origLog = console.log; console.log = (...a) => { if (typeof a[0] === 'string' && a[0].startsWith('  ✔')) origLog(...a); };
require(path.join(root, 'main.cjs'));      // the real main process: db.js, all IPC handlers, the window
const db = require(path.join(root, 'db.js'));
console.log = origLog;

app.whenReady().then(async () => {
  const sleep = (ms = 150) => new Promise((r) => setTimeout(r, ms));
  let win;
  try {
    assert.equal(db.dbError, null, String(db.dbError));

    // 0 ── static: production bundle carries no console.log / warn / debug / info
    const assets = path.join(root, 'dist', 'assets');
    const js = fs.readdirSync(assets).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(assets, f), 'utf8')).join('\n');
    for (const k of ['log', 'warn', 'debug', 'info']) assert.equal((js.match(new RegExp(`console\\.${k}\\(`, 'g')) || []).length, 0, `production bundle must not contain console.${k}(`);
    ok('the production bundle has no console.log / warn / debug / info calls (stripped by the build)');

    for (let i = 0; i < 100 && BrowserWindow.getAllWindows().length === 0; i++) await sleep(100);
    win = BrowserWindow.getAllWindows()[0]; assert.ok(win, 'the main window opened');
    const exec = (c) => win.webContents.executeJavaScript(c);
    const wait = async (cond, label, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await exec(cond)) return; } catch { /* page busy */ } await sleep(100); } throw new Error('timed out waiting for: ' + label); };
    const focus = async (id) => { if (!win.isFocused() || !(await exec('document.hasFocus()'))) { win.show(); win.focus(); win.webContents.focus(); await sleep(150); } return exec(`document.getElementById('${id}').focus()`); };
    const type = async (t) => { win.webContents.insertText(t); await sleep(80); };
    const key = async (keyCode, modifiers = []) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await sleep(150); };

    // 1 ── the preload bridge and the login page
    await wait(`document.readyState === 'complete' && !!window.api && typeof window.api.invoke === 'function'`, 'the page and window.api');
    await wait(`location.hash.includes('/login') && !!document.querySelector('input[type="password"]')`, 'the login page (not signed in)');
    const next = await exec(`window.api.invoke('quickSales:getNextId')`); assert.match(next.next_id, /^QS-\d+$/);
    ok('the built page loads, window.api (real preload) answers through real IPC, and the login page is shown when not signed in');

    // 2 ── sign in (the app keeps this flag in localStorage) and visit every module route
    await exec(`localStorage.setItem('isAuthenticated', 'true'); location.hash = '#/invoice'; location.reload();`);
    await sleep(800);
    const routes = ['/invoice', '/quick-sales/create', '/quick-sales/list', '/price-list', '/price-list/add', '/accounts/customers', '/accounts/customers/add',
      '/accounts/suppliers', '/accounts/suppliers/add', '/orders/customers', '/orders/customers/add', '/orders/suppliers', '/orders/suppliers/add', '/notifications'];
    for (const r of routes) {
      await exec(`location.hash = '#${r}'`);
      await wait(`location.hash === '#${r}' && document.getElementById('root').innerText.trim().length > 40 && !/Something went wrong|Page not found/i.test(document.body.innerText)`, `route ${r} to render`);
      await sleep(250);
      assert.ok(!/Something went wrong|Page not found/i.test(await exec('document.body.innerText')), `${r}: error or 404 page`);
    }
    await exec(`location.hash = '#/definitely-not-a-page'`); await sleep(500);
    await wait(`/Page not found/i.test(document.body.innerText)`, 'the 404 page for an unknown route');
    ok(`all ${routes.length} module routes (and the 404 page) render in the built app: no blank page, no error page`);

    // 3 ── a real Quick Sale in the built page: typed -> calculated by the shared money code -> saved via IPC -> reopened by URL
    await exec(`location.hash = '#/quick-sales/create'`); await wait(`!!document.getElementById('qs-product')`, 'the quick sale page'); await sleep(500);
    await focus('qs-product'); await type('Smoke Item'); await focus('qs-qty'); await type('3'); await focus('qs-rate'); await type('10'); await key('Enter');
    await wait(`/Smoke Item/.test(document.body.innerText)`, 'the typed line');
    await wait(`/₹\\s?30/.test(document.body.innerText)`, 'the total 30 (shared money code inside the Vite bundle)');
    await focus('qs-customer-name'); await type('Smoke Customer');
    await key('S', ['control']);
    for (let i = 0; i < 60 && !db.prepare('SELECT 1 x FROM quick_sales').get(); i++) await sleep(100);
    const qs = db.prepare('SELECT * FROM quick_sales ORDER BY rowid DESC LIMIT 1').get();
    assert.ok(qs, 'the quick sale reached the database'); assert.equal(qs.total, 30); assert.equal(qs.customer_name, 'Smoke Customer');
    await exec(`location.hash = '#/quick-sales/${qs.qs_id}'`);
    await wait(`document.getElementById('qs-customer-name') && document.getElementById('qs-customer-name').value === 'Smoke Customer'`, 'the saved quick sale to reopen');
    ok('a Quick Sale typed into the built page is totalled (₹30), saved through IPC + SQLite (customer details included) and reopens from /quick-sales/' + qs.qs_id);

    // 4 ── nothing in the renderer complained
    assert.deepEqual(rendererErrors, [], 'renderer errors:\n' + rendererErrors.join('\n'));
    ok('no renderer error, failed load or crash was reported during the whole run');

    console.log(`\nAll ${passed} checks passed.`);
    finish(0);
  } catch (e) {
    console.error('\n✖ FAILED:', (e && e.stack) || e);
    if (rendererErrors.length) console.error('renderer errors so far:\n  ' + rendererErrors.join('\n  '));
    try { console.error('page text:', (await win.webContents.executeJavaScript('document.body.innerText')).replace(/\s+/g, ' ').slice(0, 500)); } catch { /* ignore */ }
    finish(1);
  }
});

async function finish(code) {
  // main.cjs quits the app when the last window closes (`window-all-closed`): that would end the process with exit code 0 and hide a failure.
  // Switch that handler off first; app.exit(code) below is the only way out.
  app.removeAllListeners('window-all-closed');
  // close the window first and let pending IPC calls end, so no handler runs against a closed database
  for (const w of BrowserWindow.getAllWindows()) { try { w.destroy(); } catch { /* ignore */ } }
  await new Promise((r) => setTimeout(r, 400));
  try { db.close(); } catch { /* ignore */ } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ } app.exit(code);
}
