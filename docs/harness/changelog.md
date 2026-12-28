# Harness changelog

## 1.0.0 - 2026-12-28 (draft, before independent review)
First version, built on branch `feat/harness-v1`.
- Skills-first design: one main agent wears the analyst, architect, tester and developer hats through skills; the conductor skill runs the loop and the owner gates G0-G4.
- One separate agent: `ags-reviewer` (fresh context, read-only, different model), twice per standard change.
- Skills: `ags-deliver`, `ags-analyze`, `ags-design`, `ags-ui-craft`, `ags-test-plan`, `ags-build`, `ags-verify`, `ags-review`, `ags-close`, `ags-improve`, `ags-erp-knowledge`.
- Hooks: `guard-protected-files.js`, `guard-bash.js`, `check-test-output.js`, `session-context.js`, with 21 tests; frozen-migration manifest for v1-v7.
- `.delivery/` working folder with templates; `scripts/check-harness.js`; this guide.
