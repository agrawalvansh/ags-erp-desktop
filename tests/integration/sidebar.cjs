// Integration test for the hover sidebar (the REAL src/pages/NavBar.jsx in Electron; hover via mouseover / mouseout, real key presses) and for
// the Invoice / Quick Sale header date + time boxes (the REAL class strings read from the source files).
//   npm run test:integration:sidebar      (needs `npx vite build` first: it uses the built stylesheet in dist/)
const { app, BrowserWindow } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-sidebar-'));
let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };
const R = (f) => JSON.stringify(path.join(root, f).replace(/\\/g, '/'));

// the exact class strings the pages use for the header boxes
const pick = (file, re) => { const m = fs.readFileSync(path.join(root, file), 'utf8').match(re); assert.ok(m, `${file}: header class string not found`); return m[1]; };
const headers = ['src/modules/invoice/Invoice.jsx', 'src/modules/quick-sales/CreateQuickSales.jsx'].map((f) => ({
  file: f, date: pick(f, /className="(w-40 text-sm[^"]*)"/), time: pick(f, /className="(w-32 text-sm[^"]*)"/),
}));

esbuild.buildSync({
  stdin: {
    contents: `
      import React from 'react';
      import { createRoot } from 'react-dom/client';
      import { MemoryRouter } from 'react-router-dom';
      import { AuthProvider } from ${R('src/AuthContext.jsx')};
      import NavBar from ${R('src/pages/NavBar.jsx')};
      import DateInput from ${R('src/components/DateInput.jsx')};
      window.api = { invoke: async () => ({ count: 3 }), onNotificationCountUpdate: () => () => {} };
      const headers = ${JSON.stringify(headers)};
      function App() {
        return (<AuthProvider><MemoryRouter initialEntries={['/accounts/customers']}>
          <NavBar />
          <div className="app-content" id="page"><div style={{ padding: 16 }}>
            {headers.map((h, i) => (<div key={i} style={{ display: 'flex', gap: 16, marginBottom: 12 }}>
              <div id={'d' + i}><DateInput aria-label="date" value="2026-11-23" onChange={() => {}} className={h.date} /></div>
              <div id={'t' + i}><input aria-label="time" type="time" defaultValue="23:11" className={h.time} /></div></div>))}
          </div></div>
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
  const win = new BrowserWindow({ width: 1000, height: 700, show: true, x: 30, y: 30 });
  win.setIgnoreMouseEvents(true); // the real cursor must not hover the test window: only the dispatched events count
  win.webContents.on('console-message', (e) => { if (e.level === 'warning' || e.level === 'error') console.log('[renderer]', String(e.message).slice(0, 300)); });
  const js = (c) => win.webContents.executeJavaScript(c);
  const sleep = (ms = 120) => new Promise((r) => setTimeout(r, ms));
  const navW = () => js(`Math.round(document.querySelector('nav').getBoundingClientRect().width)`);
  const pageLeft = () => js(`Math.round(document.getElementById('page').getBoundingClientRect().left)`);
  // Pointer: React derives mouseenter / mouseleave from mouseout (target = element left, relatedTarget = element entered), so that is what is dispatched.
  // (Electron's synthetic mouseMove is unreliable here: the real OS cursor and background windows interfere.)
  const pointer = (x) => js(x < 100
    ? `(() => { const n = document.querySelector('nav'); document.getElementById('page').dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: n })); })()`
    : `(() => { const n = document.querySelector('nav'); n.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.getElementById('page') })); })()`);
  const move = async (x, y, ms = 500) => { await pointer(x); await sleep(ms); };
  // wait until the sidebar settles at the expected width (hover timers + animation), at most ~3 s
  const settle = async (x, y, want) => { await pointer(x); for (let i = 0; i < 12; i++) { if ((await navW()) === want) break; await sleep(250); } await sleep(300); return navW(); };
  try {
    await win.loadFile(path.join(tmp, 'page.html')); await sleep(600);
    await js(`localStorage.clear()`); await settle(900, 400, 72);

    assert.equal(await navW(), 72); assert.equal(await pageLeft(), 72);
    ok('starts as a slim 72px icon rail and the page starts right after it');
    assert.equal(await js(`document.querySelectorAll('.nav-dropdown-open').length`), 0); ok('no sub-menu is open inside the rail');

    assert.equal(await settle(900, 400, 72), 72); ok('pointer over the page: sidebar stays a rail');
    assert.equal(await settle(30, 300, 240), 240); ok('pointer on the sidebar: it opens to 240px');
    { const pl = await pageLeft(); assert.equal(pl, 72, 'page left = ' + pl + ', pinned=' + await js("localStorage.getItem('ags.sidebar.pinned')") + ', navW=' + await navW()); } ok('while it is open the PAGE DOES NOT MOVE (the sidebar opens over it, nothing re-wraps)');
    assert.ok((await js(`getComputedStyle(document.querySelector('nav')).boxShadow`)) !== 'none'); ok('an open (unpinned) sidebar has a soft shadow so it reads as a layer');
    assert.equal(await settle(900, 400, 72), 72); ok('pointer leaves: it closes back to the rail');

    // smoothness: width passes through intermediate values
    const seen = new Set();
    await pointer(30); for (let i = 0; i < 24; i++) { seen.add(await navW()); await sleep(15); }
    assert.ok([...seen].some((w) => w > 72 && w < 240), `width animates (saw ${[...seen].join(',')})`); ok('opening is animated (intermediate widths seen: ' + [...seen].join(', ') + ')');
    await move(900, 400);

    // pin
    await move(30, 300);
    await js(`[...document.querySelectorAll('nav button')].find(b => /Keep sidebar open/.test(b.textContent)).click()`); await sleep(500);
    assert.equal(await navW(), 240); assert.equal(await pageLeft(), 240); ok('Pin keeps it open and the page makes room (the old layout)');
    assert.equal(await js(`localStorage.getItem('ags.sidebar.pinned')`), '1'); ok('the choice is remembered');
    await move(900, 400); assert.equal(await navW(), 240); ok('pinned: pointer leaving does not close it');
    await move(30, 300);
    await js(`[...document.querySelectorAll('nav button')].find(b => /Unpin sidebar/.test(b.textContent)).click()`); await move(900, 400);
    assert.equal(await navW(), 72); assert.equal(await pageLeft(), 72); ok('Unpin returns to the rail');

    // keyboard
    win.focus(); await js(`document.body.focus()`);
    for (let i = 0; i < 40 && !(await js('document.hasFocus()')); i++) { win.show(); win.focus(); await sleep(100); }
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' }); await sleep(500);
    assert.equal(await js(`document.querySelector('nav').contains(document.activeElement)`), true);
    assert.equal(await navW(), 240); ok('keyboard users: tabbing into the sidebar opens it');

    // owner's header boxes with the real class strings, at 150% zoom like the owner's screen
    await js(`document.activeElement.blur()`); await move(900, 400);
    win.webContents.setZoomFactor(1.5); await sleep(400);
    for (let i = 0; i < headers.length; i++) {
      const r = await js(`(() => { const d = document.querySelector('#d${i} input[type=text]'); const t = document.querySelector('#t${i} input');
        return { dateW: Math.round(d.getBoundingClientRect().width), dateClipped: d.scrollWidth > d.clientWidth, timeW: Math.round(t.getBoundingClientRect().width) }; })()`);
      assert.ok(r.dateW >= 150, `${headers[i].file}: date box is ${r.dateW}px wide`); assert.equal(r.dateClipped, false, `${headers[i].file}: date text clipped`);
      assert.ok(r.timeW >= 120, `${headers[i].file}: time box is ${r.timeW}px wide`);
      ok(`${path.basename(headers[i].file)}: date box ${r.dateW}px (text not clipped), time box ${r.timeW}px`);
    }
    fs.writeFileSync(path.join(tmp, 'headers.png'), (await win.webContents.capturePage()).toPNG());
    win.webContents.setZoomFactor(1);
    await move(30, 300); fs.writeFileSync(path.join(tmp, 'open.png'), (await win.webContents.capturePage()).toPNG());
    console.log(`\nAll ${passed} checks passed.`); console.log('SCREENSHOTS ' + tmp);
    app.exit(0);
  } catch (e) { console.error('\n✖ FAILED:', e && e.stack || e); app.exit(1); }
});
