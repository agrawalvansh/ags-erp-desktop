# IPC contract and the handler registry

Contents: today · rules · shrink plan (registry) · what must not be generalised · risks

Sources: Electron docs "Inter-Process Communication", "Security", "Context Isolation", "Sandbox" (high confidence for the rules; the registry shape is judgement). Corrected after the senior-developer review (review-3-dev F1-F4), which checked each point against the repo.

## Today (counted 2026-12-29; re-count with `grep -c "^\s*ipcMain.handle(" ipcHandlers.js main.cjs`)
`preload.js` holds `ALLOWED_CHANNELS` (a `Set`, 80 names, including `auth:login`, which also has its own `exposed.login` shorthand) and forwards `invoke` for those names. `ipcHandlers.js` registers 76 `ipcMain.handle` channels in one closure and `main.cjs` registers 4 more: 80 in all, the same as the allow-list. (A plain `grep -c "ipcMain.handle"` says 77 because it also matches a comment on line 2: count lines that start with `ipcMain.handle(`.) Each handler in `ipcHandlers.js` is wrapped by `wrap(fn)`, which catches errors and returns `{ error: err.message }`. There is no sender check and no per-channel argument schema: validation is hand-written inside each handler (for example `validateOrderMoney` coerces with `Number()` and accepts empty rates), so it varies. The window loads `dist/index.html` with `contextIsolation: true`, `nodeIntegration: false` and no explicit `sandbox` key (the Electron default, sandbox on, applies).

## Rules
1. Expose one function per operation; never the raw `ipcRenderer`, never a generic "call any channel".
2. Validate arguments in main for every channel; treat the renderer as untrusted even though it is the app's own UI.
3. Use `invoke`/`handle`; never `sendSync` (it blocks the renderer). Payloads are plain structured-cloneable data.
4. Return `{ error }` instead of throwing: a thrown error reaches the caller as its message only.
5. Sender check: for a `file://` page the frame *origin* is only `file://`, which proves "some local file", not "our page" (judgement, from the Electron docs; not run in a window). Compare `senderFrame.url` with the URL of the app's own `index.html`, or move to a custom `app://` protocol so a real origin exists. Apply it in a thin guarded `ipcMain` that **only `main.cjs` passes in**; the 13 integration scripts that load `ipcHandlers.js` call handlers on a fake `ipcMain` with an empty event (`h[c]({}, payload)`) and must keep working. Test both the refusal and the fake path.
6. Set `sandbox: true` explicitly in `webPreferences` so a later edit cannot drop it silently. A sandboxed preload can `require` only `electron`: never turn the sandbox off to share code.

## Shrink plan: a table-driven registry (judgement; build it behind tests)
Replace the hand-written registrations with one list of entries `{ channel, input, handler }` and one function that applies, in order: the argument check, the handler, and the `{ success | error }` wrapper. The registry must still call `ipcMain.handle(channel, fn)` so the fake `ipcMain` in tests keeps working. Constraints found in review:
- **Schemas pin today's accepted inputs first.** The money fields are text inputs, so the renderer sends numeric strings, empty strings and `null`. The characterization test of a channel includes the loosest forms it accepts today (strings, empty, null, extra fields). The validator is "coerce, then check", written as tiny hand-made functions in `shared/` (no new dependency unless the owner approves one). A stricter rule is a separate behaviour change.
- **Transactions are opt-in per entry** (`tx: true`, default off), only for synchronous handlers. Four handlers are `async` and await a network call (`products:create`, `products:update`, `translate:*`); better-sqlite3 transaction functions do not work with async functions (the transaction commits at the first `await`). Only 14 `db.transaction` uses exist today; wrapping every writer centrally would add atomicity that does not exist now, which is a behaviour change inside a "no behaviour change" refactor. Note too that returning `{ error }` does not roll back: only a throw does.
- **The channel list for the preload stays a literal in `preload.js`.** The sandboxed preload cannot load a shared file. The single-list guarantee is the existing `tests/unit/ipcParity` check (both directions); bundling the preload with esbuild from one `channels` file is an option for later, never `sandbox: false`.
- **Schema explicit per channel.** A generic "any object" input drops the validation the registry exists to guarantee. Customer and supplier CRUD that is truly identical becomes one entry parameterised by a table name taken from a fixed whitelist in the code, never from renderer text.
- Migrate one family at a time (products, then customer/supplier CRUD, then orders); after each family tests are green and no handler body changed.

## What must not be generalised
Invoice create/update, payments and anything with ledger side effects keep their own explicit handlers: their differences are business rules (identity, linked entries, status recalculation); flags there are the wrong abstraction (Metz).

## Risks
Changing the result shape breaks every caller: the registry keeps today's `{ success } | { error }`. `tests/unit/ipcParity`, `invoiceStatus`, `ledgerIdentityGuard` and similar read source text with regexes and break when files move. They are baseline tests locked by the harness: the **tester hat** moves the stage back to `test-planned` (the hook asks the owner), records the reason in `decisions.md` and edits them as an explicit EDIT; do not route around the lock. They are also structure-coupled (`ags-test-craft` rule 1): list them for conversion to behaviour tests once handler tests can run in plain Node.
