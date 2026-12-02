// SMOKE TEST of the PACKAGED app (electron-builder --dir output): starts release\win-unpacked\ags-erp.exe on a TEMPORARY data folder,
// checks it stays running, that it created its database with the right schema (so the native SQLite module loads inside the package),
// then stops it. Nothing outside the temp folder is touched; %APPDATA%\ags-erp is never used.
//
//   npx electron-builder --dir -c.win.signAndEditExecutable=false     (build the unpacked app first)
//   npm run smoke:packaged            (optional: $env:PACKAGED_EXE="C:\path\to\ags-erp.exe")
const { app } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const { spawn, spawnSync } = require('child_process');
const root = path.join(__dirname, '..');
const exe = process.env.PACKAGED_EXE || path.join(root, 'release', 'win-unpacked', 'ags-erp.exe');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-packaged-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let child; let failed = false;
const ok = (m) => console.log(`  ✔ ${m}`);
const bad = (m) => { failed = true; console.error(`  ✖ ${m}`); };

(async () => {
  try {
    if (!fs.existsSync(exe)) throw new Error(`packaged app not found: ${exe} — build it first (npx electron-builder --dir -c.win.signAndEditExecutable=false)`);
    const unpacked = path.join(path.dirname(exe), 'resources', 'app.asar.unpacked', 'node_modules', 'better-sqlite3');
    const nativeFiles = [];
    (function walk(d) { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/win32-x64\.node$|better_sqlite3\.node$/.test(e.name)) nativeFiles.push(p); } })(unpacked);
    if (nativeFiles.length === 0) throw new Error('no Windows build of better-sqlite3 is inside app.asar.unpacked');
    ok(`the native database module is in the package (${path.basename(nativeFiles[0])})`);

    child = spawn(exe, [`--user-data-dir=${tmp}`], { stdio: 'ignore', windowsHide: false });
    let exited = null; child.on('exit', (code) => { exited = code; });
    const db = path.join(tmp, 'erp.db');
    for (let i = 0; i < 150 && !fs.existsSync(db) && exited === null; i++) await sleep(200);
    if (exited !== null) throw new Error(`the app exited by itself (code ${exited}) before creating its database`);
    if (!fs.existsSync(db)) throw new Error('the app did not create erp.db within 30 s');
    await sleep(6000);
    if (exited !== null) throw new Error(`the app stopped running after start-up (exit code ${exited})`);
    ok('the packaged app started, created its database and is still running 6 s later');

    const Database = require('better-sqlite3');
    const h = new Database(db, { readonly: true, fileMustExist: true });
    const version = h.prepare('SELECT version FROM schema_version WHERE id = 1').get().version;
    const tables = h.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type = 'table'").get().c;
    const cols = h.prepare('PRAGMA table_info(quick_sales)').all().map((c) => c.name);
    h.close();
    const dbJs = fs.readFileSync(path.join(root, 'db.js'), 'utf8');
    const newest = Math.max(...[...dbJs.matchAll(/version: (\d+),/g)].map((m) => +m[1]));
    if (version !== newest) bad(`schema_version is ${version}, expected ${newest}`); else ok(`schema_version = ${version} (the newest migration)`);
    if (tables < 20) bad(`only ${tables} tables`); else ok(`${tables} tables created`);
    if (!['customer_name', 'customer_mobile', 'customer_address'].every((c) => cols.includes(c))) bad('quick_sales is missing the customer columns'); else ok('quick_sales has the customer columns');
  } catch (e) {
    bad(e && e.message ? e.message : String(e));
  } finally {
    if (child && child.pid) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    await sleep(1500);
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
    console.log(failed ? '\n✖ FAILED' : '\nAll packaged-app checks passed.');
    app.exit(failed ? 1 : 0);
  }
})();
