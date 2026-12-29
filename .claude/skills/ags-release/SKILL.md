---
name: ags-release
description: Prepares a build for the shop - checks the build gate, protects the data (backup first), rehearses migrations on a copy, builds and smoke-tests the installer, writes release notes and the rollback plan - and ends with the owner's own install (gate G5). Started by the owner only; also the last step of a hotfix. No git tags are ever created.
argument-hint: "<version | hotfix CHG-nnn>"
disable-model-invocation: true
---

# Release (you prepare it; the owner installs it)

The owner starts this skill ("make a build for 2.9.0"). It is not part of a normal change. **No git tags, no GitHub releases** (owner decision 2026-12-27). Nothing is pushed or installed on the shop PC by the harness.

## 1. Build gate (all must be true; list each with evidence)
- every tracker item of the release is `Done`; no open blocker/major finding; the open changes are closed or parked;
- fresh `verify-report.md` for the release: `npm run harness:check`, unit, lint, a11y lint, build, ALL integration suites, window suites last;
- the owner's checks for the release (the `uat.md` of each change, `docs/testing.md`) passed and are logged;
- every migration in the release was rehearsed on a COPY of the real data: `COMPARE_DB=docs/erp-PROD.db npm run report:prod-readiness` -> 0 FAIL (never the live file), and the frozen manifest is updated for the new migration only after the release is built and the owner says so (`freeze.js write` asks);
- `docs/RELEASE_NOTES_x.y.z.md` written in plain language (what changed, how to upgrade, what to check, what could look different).

## 2. Protect the data
Tell the owner, in plain words, BEFORE they install: close the app, **copy `erp.db` (and the newest `erp.db.backup-*`) from the app data folder to a safe place**, name the copy with today's date. The harness never touches that folder. For a hotfix or a migration also say: "to go back, close the app, install the previous version and put the copy back in place: a migration cannot be undone any other way". The first release under this harness includes **one rehearsed restore** on the copy of the real data.

## 3. Build and smoke
`npx vite build`; the installer build (`npm run build:win`; it needs Windows Developer Mode or an elevated terminal: To-Do R4); `npm run test:integration:dist-smoke`; `npm run smoke:packaged` (needs `npx electron-builder --dir -c.win.signAndEditExecutable=false`). Record the real output in `release.md` (template). Check the installer file exists and its size is sensible. Do not sign, upload or publish anything.

## 4. Gate G5: "I install it at the shop"
One message: what is in the release, what to back up first, the install steps, the 5-10 checks to do on the first morning (invoice, payment, ledger totals match yesterday, a print), and how to go back. The owner installs and reports. Record "G5 done" and the result in `release.md`, the tracker release board and `decisions.md`. Update the tracker (release row -> released) and, when a migration shipped, propose the frozen-manifest update for the owner to approve.

## Hotfix path
For `kind: hotfix`: the fix is verified and reviewed (`ags-deliver`), then this skill with a minimal gate (verify + the failing-test-now-green + data-safety check + backup + rollback). If stored data was wrong, the repair of existing rows is its own `risky` change with a copy-of-real-data rehearsal.
