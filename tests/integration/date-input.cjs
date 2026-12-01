// Integration test for the shared DateInput (dd/mm/yyyy field). The REAL component is bundled with esbuild and driven
// inside Electron (Chromium), like a person would: typing digits, an impossible date, clearing, a value changed from
// outside, the calendar picker, and the width classes.   npm run test:integration:date-input
const { app, BrowserWindow } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-date-'));
let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };

esbuild.buildSync({
  stdin: {
    contents: `
      import React, { useState } from 'react';
      import { createRoot } from 'react-dom/client';
      import DateInput from ${JSON.stringify(path.join(root, 'src/components/DateInput.jsx').replace(/\\/g, '/'))};
      window.__reported = [];
      function App() {
        const [v, setV] = useState('2026-11-23');
        window.__setValue = setV;
        return (<div style={{ padding: 24 }}>
          <DateInput id="d" name="date" value={v} className="w-40 px-3 py-2 bg-[#F2F4F6] rounded-lg text-sm"
            onChange={(e) => { window.__reported.push({ name: e.target.name, value: e.target.value }); setV(e.target.value); }} />
          <span id="stored">{v}</span>
        </div>);
      }
      createRoot(document.getElementById('root')).render(<App />);
    `,
    resolveDir: root, loader: 'jsx',
  },
  bundle: true, outfile: path.join(tmp, 'bundle.js'), format: 'iife', jsx: 'automatic', logLevel: 'error',
  nodePaths: [path.join(root, 'node_modules')], loader: { '.js': 'jsx' },
});
fs.writeFileSync(path.join(tmp, 'page.html'), '<!doctype html><meta charset="utf-8"><body><div id="root"></div><script src="bundle.js"></script></body>');

app.whenReady().then(async () => {
  // a real, focused window: blur / focus events only fire in one (the window is closed again at the end)
  const win = new BrowserWindow({ width: 420, height: 160, show: true, x: 40, y: 40 });
  win.focus();
  const js = (code) => win.webContents.executeJavaScript(code);
  await win.loadFile(path.join(tmp, 'page.html'));
  await new Promise((r) => setTimeout(r, 400));
  const sleep = (ms = 60) => new Promise((r) => setTimeout(r, ms));
  // blur / focus events only fire while the window really has focus: wait for it (another window may have just closed)
  for (let i = 0; i < 40 && !(await js('document.hasFocus()')); i++) { win.show(); win.focus(); await sleep(100); }
  assert.equal(await js('document.hasFocus()'), true, 'the test window never got focus');
  // typing = what the browser does: set the value and fire an input event (React reads that)
  const type = async (text) => { await js(`(()=>{const el=document.getElementById('d'); el.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el, ${JSON.stringify(text)}); el.dispatchEvent(new Event('input',{bubbles:true}));})()`); await sleep(); };
  const state = () => js(`({ text: document.getElementById('d').value, invalid: document.getElementById('d').getAttribute('aria-invalid'), stored: document.getElementById('stored').textContent, reported: window.__reported.map(r=>r.value) })`);
  const blur = async () => { await js(`document.getElementById('d').blur()`); await sleep(); };

  try {
    let s = await state();
    assert.equal(s.text, '23/11/2026'); assert.equal(s.stored, '2026-11-23');
    ok('shows the stored date 2026-11-23 as 23/11/2026');

    for (const [typed, shown] of [['0', '0'], ['05', '05'], ['050', '05/0'], ['0501', '05/01'], ['05012', '05/01/2'], ['05/01/2027', '05/01/2027'], ['05012027', '05/01/2027'], ['0a5-0.1x2027', '05/01/2027']]) {
      await type(typed); s = await state(); assert.equal(s.text, shown, `typed ${typed}`);
    }
    assert.equal(s.stored, '2027-01-05'); assert.deepEqual(s.reported.slice(-1), ['2027-01-05']);
    ok('typing inserts the slashes, ignores letters, and a complete date is reported as 2027-01-05');
    assert.equal((await js(`window.__reported.at(-1).name`)), 'date'); ok('the field name is passed on (forms that read e.target.name keep working)');

    const before = (await state()).reported.length;
    await type('31022027'); s = await state();
    assert.equal(s.text, '31/02/2027'); assert.equal(s.invalid, 'true'); assert.equal(s.reported.length, before, 'an impossible date must not be reported');
    assert.equal(s.stored, '2027-01-05');
    await blur(); s = await state();
    assert.equal(s.text, '05/01/2027'); assert.equal(s.invalid, null);
    ok('31/02/2027 is flagged invalid, never reported, and on leaving the box the last good date (05/01/2027) returns');

    await type('29022028'); s = await state(); assert.equal(s.stored, '2028-02-29'); assert.equal(s.invalid, null);
    await type('29022027'); s = await state(); assert.equal(s.invalid, 'true'); await blur();
    ok('leap day: 29/02/2028 accepted, 29/02/2027 refused');

    await type('0501'); await blur(); s = await state();
    assert.equal(s.text, '29/02/2028'); ok('an unfinished date (05/01) is dropped on blur, the previous date stays');

    await type(''); s = await state(); assert.equal(s.stored, ''); assert.deepEqual(s.reported.slice(-1), ['']);
    ok('clearing the box reports an empty value');

    await js(`window.__setValue('2030-12-25')`); await sleep(); s = await state();
    assert.equal(s.text, '25/12/2030'); ok('a value changed from outside (loading a record) is shown as 25/12/2030');

    await js(`(()=>{const p=document.querySelector('input[type=date]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(p,'2026-07-04'); p.dispatchEvent(new Event('input',{bubbles:true}));})()`); await sleep();
    s = await state(); assert.equal(s.text, '04/07/2026'); assert.equal(s.stored, '2026-07-04');
    ok('a date picked in the calendar popup is shown as 04/07/2026 and stored as 2026-07-04');

    const err = await js(`(()=>{try{document.querySelector('button[aria-label="Open calendar"]').click(); return null;}catch(e){return String(e);}})()`);
    assert.equal(err, null); ok('the calendar button opens without error');

    const dom = await js(`({ wrapper: document.getElementById('d').parentElement.className, input: document.getElementById('d').className, label: document.getElementById('d').getAttribute('aria-label'), mode: document.getElementById('d').getAttribute('inputmode'), btn: document.querySelector('button[aria-label="Open calendar"]') !== null })`);
    assert.match(dom.wrapper, /\bw-40\b/); assert.doesNotMatch(dom.input.replace('w-full', ''), /\bw-40\b/); assert.match(dom.input, /\bw-full\b/);
    assert.equal(dom.mode, 'numeric'); assert.ok(dom.btn);
    ok('the caller\'s width class (w-40) moves to the wrapper, the input fills it; numeric keyboard hint and a calendar button exist');
    console.log(`\nAll ${passed} checks passed.`);
    app.exit(0);
  } catch (e) { console.error('\n✖ FAILED:', e && e.stack || e); app.exit(1); }
});
