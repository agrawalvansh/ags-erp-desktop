# Open-source contribution candidates (handoff file)

*Written 2026-12-02 at the end of the 2.8.0 dependency upgrade. Purpose: places where AGS ERP hit a missing feature, a bug or a documentation gap in a tool it uses and had to build a workaround — each one may be worth an upstream issue or pull request. **Everything below is a candidate, not a confirmed upstream gap:** nobody has searched the upstream trackers yet (that is step 1 of the next session). Contains no business data.*

## How to use this file (next session)
1. For each candidate: search the upstream issues / PRs / release notes (is it already fixed, already reported, is the project maintained?).
2. Pick **one or two** with the best chance: small, clear, backed by evidence from this project. Documentation fixes and clearer error messages are the easiest first contributions.
3. Reproduce with **synthetic data on the current stable versions** (never use anything from a real `erp.db`), write the exact steps.
4. Read the project's `CONTRIBUTING`, comment on or open an issue first if they ask for it, then make a small PR with a test.
5. **The owner approves every issue / PR text before it is posted** (public, hard to undo). Use the **personal GitHub account and e-mail**; check the employer's open-source / outside-activity policy first (the work is done on a corporate laptop).

*Suggested prompt for the new session:* "Read docs/open-source-contribution-candidates.md. Verify each candidate against the upstream trackers (read-only), tell me which one or two are worth contributing, and prepare a reproduction and a draft issue / PR — do not post anything."

## Candidates

### 1. Default printer in Electron  — *start here (also helps our own app)*
- **Where:** Electron `webContents.getPrintersAsync()`; our code `main.cjs` → `print:listPrinters`.
- **What we saw:** the printer list no longer says which printer is the Windows default — `PrinterInfo.isDefault` and `status` were removed in Electron 36 (found in the breaking-changes page), so `isDefault` is `undefined` for every printer. Our print dialog therefore shows "Default Printer" as a separate choice and cannot name the real default.
- **Owner's lead:** the owner saw an issue and an accepted PR that added a default-printer capability in Electron 45. **Not seen in the release notes read during the upgrade** — verify what exactly was added (API name, docs page) and in which version.
- **Next step:** if the API exists, **use it in `print:listPrinters`** (small change in our app, unit test next to `tests/unit/printPdf.test.js`). If something is still missing (e.g. status, or the default on a specific Windows setup), that is the upstream issue.

### 2. Vite 8 migration guide and error messages
- **Where:** vite.dev migration guide; our `vite.config.mjs`.
- **What we saw (Vite 6 → 8.4.1):** (a) `esbuild: { pure: ['console.log', …] }` is silently ignored (Vite prints "Both esbuild and oxc options were set … esbuild options will be ignored"); the guide gives no mapping for `pure`. The working replacement is `build.rolldownOptions.treeshake.manualPureFunctions`. (b) The object form of `output.manualChunks` fails at build time with `TypeError: manualChunks is not a function` plus a warning "Invalid type: Expected Function but received Object" — the guide says object form is unsupported, but the error does not point to `codeSplitting.groups`. (c) `build.commonjsOptions` becomes a no-op without a message.
- **Upstream change:** a docs entry mapping `esbuild.pure` / `manualChunks` object / `commonjsOptions` to their Vite 8 equivalents, or a clearer error message.
- **Evidence we have:** the exact messages above and the working config in `vite.config.mjs`; the test `tests/integration/dist-smoke.cjs` proves console calls are stripped.

### 3. `node-pdf-printer` (npm) — our PDF-to-printer path before 2.7.1
- **Where:** `node_modules/node-pdf-printer/src/index.js`.
- **What we saw:** `printFiles` writes a `printTmp.bat` **inside the package folder** (read-only under Program Files), the bat ends with `exit /b 0`, so a **missing printer or missing PDF is reported as success**; `listPrinter` pipes `cscript prnmngr.vbs` through `find`, which fails when GNU `find` (Git Bash) comes first in `PATH`; the bundled `PDFtoPrinter.exe` itself exits 0 for an unknown printer and for a missing file (checked on the real exe).
- **Our workaround:** `shared/printPdf.js` (`execFile`, checks the PDF, the helper and that the printer is installed, friendly errors, 60 s limit) + unit tests `tests/unit/printPdf.test.js`.
- **Upstream change:** report as an issue; a PR with `execFile`, real exit codes and no temp `.bat` only makes sense if the package is still maintained (check last release / issue activity first).

### 4. electron-builder 26 — messages and migration notes
- **Where:** electron-builder; our `package.json` `build` block.
- **What we saw (24 → 26.18):** (a) with a native module that already ships an N-API prebuilt binary, packaging still tries to rebuild it and logs `⨯ Attempting to build a module with a space in the path` while continuing — it looks like a failure but is harmless; `build.npmRebuild: false` removes the attempt. (b) `build.includeSubNodeModules` now fails the config schema (`unknown property`) with no deprecation notice. (c) On Windows without Developer Mode the installer step fails on a symlink privilege in `winCodeSign` (known, long-standing — check whether it is still open).
- **Upstream change:** clearer log level / message, a note in the migration docs.

### 5. lucide-react 1.0 migration notes
- **Where:** lucide release notes / docs.
- **What we saw:** the 1.0 notes list brand-icon removal, default `aria-hidden` and the UMD removal, but no list of renamed or deprecated icon names. We import 45 icons, 6 of them under old names (`Edit`, `AlertTriangle`, `AlertCircle`, `CheckCircle2`, `Home`, `Filter`) that still work as aliases; the current names exist too (`SquarePen`, `TriangleAlert`, `CircleAlert`, `CircleCheck`, `House`, `Funnel`).
- **Upstream change:** a documented alias / rename table. **Our side:** `tests/unit/lucideIcons.test.js` checks every imported icon exists in the installed version.

### 6. ESLint 10 support in `eslint-plugin-react` and `eslint-plugin-jsx-a11y`
- **Where:** those two plugins' peer ranges.
- **What we saw:** both are at their latest version and declare `eslint ^9` at most (`eslint-plugin-react@7.37.5`, `eslint-plugin-jsx-a11y@6.10.2`), which is why this project stays on ESLint 9.39.5 although 10.16 exists.
- **Next step:** look for open PRs / issues about ESLint 10; the useful contribution is testing and reviewing, not a duplicate PR.

## Not upstream bugs (keep out of the issue trackers)
- Our Electron **window tests** are sensitive to the real mouse / keyboard focus — that is the test harness (`tests/integration/*.cjs`), not an Electron bug.
- The 79 React-Compiler lint hints of `eslint-plugin-react-hooks` 7 are findings in *our* code (see `docs/dependency-upgrade-2026-12.md`).
