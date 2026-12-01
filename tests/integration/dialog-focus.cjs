// Integration test for the app-wide dialog focus manager (src/utils/dialogFocus.js), driven with REAL key presses in
// Electron: focus moves into a dialog, Tab / Shift+Tab stay inside it, focus pulled out is brought back, and closing the
// dialog returns focus to the button that opened it.   npm run test:integration:dialog-focus
const { app, BrowserWindow } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-dlg-'));
let passed = 0; const ok = (n) => { passed++; console.log(`  ✔ ${n}`); };

esbuild.buildSync({
  stdin: { contents: `import { installDialogFocusManager } from ${JSON.stringify(path.join(root, 'src/utils/dialogFocus.js').replace(/\\/g, '/'))}; window.__uninstall = installDialogFocusManager();`, resolveDir: root, loader: 'js' },
  bundle: true, outfile: path.join(tmp, 'bundle.js'), format: 'iife', logLevel: 'error',
});
fs.writeFileSync(path.join(tmp, 'page.html'), `<!doctype html><meta charset="utf-8"><body>
  <button id="before">Before</button>
  <button id="opener">Open dialog</button>
  <button id="after">After</button>
  <div id="host"></div>
  <script src="bundle.js"></script>
  <script>
    window.openDialog = () => { document.getElementById('host').innerHTML =
      '<div role="presentation" style="position:fixed;inset:0;background:#fff8"><div id="dlg" role="dialog" aria-modal="true" aria-labelledby="t" style="background:#fff;margin:20px;padding:10px">' +
      '<h2 id="t">Delete?</h2><input id="a" aria-label="Reason"><button id="cancel">Cancel</button><button id="confirm">Delete</button></div></div>'; };
    window.closeDialog = () => { document.getElementById('host').innerHTML = ''; };
  </script></body>`);

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 480, height: 320, show: true, x: 40, y: 40 });
  win.focus();
  const js = (c) => win.webContents.executeJavaScript(c);
  const sleep = (ms = 120) => new Promise((r) => setTimeout(r, ms));
  const active = () => js('document.activeElement && document.activeElement.id');
  const press = async (shift = false) => {
    const mods = shift ? ['shift'] : [];
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab', modifiers: mods });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab', modifiers: mods });
    await sleep(80);
  };
  try {
    await win.loadFile(path.join(tmp, 'page.html')); await sleep(400); win.focus();
    for (let i = 0; i < 40 && !(await js('document.hasFocus()')); i++) { win.show(); win.focus(); await sleep(100); }
    assert.equal(await js('document.hasFocus()'), true, 'the test window never got focus');
    await js(`document.getElementById('opener').focus()`); await sleep();
    assert.equal(await active(), 'opener');

    await js('window.openDialog()'); await sleep(300);
    assert.equal(await active(), 'a'); ok('opening a dialog moves focus into it (first control: "Reason")');

    await press(); assert.equal(await active(), 'cancel');
    await press(); assert.equal(await active(), 'confirm');
    await press(); assert.equal(await active(), 'a'); ok('Tab past the last control wraps to the first (never reaches the page behind)');

    await press(true); assert.equal(await active(), 'confirm'); ok('Shift+Tab from the first control wraps to the last');

    await js(`document.getElementById('after').focus()`); await sleep(150);
    assert.notEqual(await active(), 'after'); assert.ok(await js(`document.getElementById('dlg').contains(document.activeElement)`));
    ok('focus pushed to a control behind the dialog is brought back inside');

    await js('window.closeDialog()'); await sleep(300);
    assert.equal(await active(), 'opener'); ok('closing the dialog returns focus to the button that opened it');

    await press(); assert.equal(await active(), 'after'); ok('after closing, Tab works normally again (Open dialog -> After)');
    console.log(`\nAll ${passed} checks passed.`);
    app.exit(0);
  } catch (e) { console.error('\n✖ FAILED:', e && e.stack || e); app.exit(1); }
});
