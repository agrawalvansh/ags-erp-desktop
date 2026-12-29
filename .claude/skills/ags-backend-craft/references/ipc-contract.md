# IPC contract and the handler registry

Contents: today · rules · shrink plan (registry) · what must not be generalised · risks

Sources: Electron docs "Inter-Process Communication", "Security", "Context Isolation" (paraphrased by the fetch tool; high confidence for the rules, the registry shape is judgement).

## Today (measured)
`preload.js` holds `ALLOWED_CHANNELS` (a `Set`) and forwards `invoke` for those names; `ipcHandlers.js` registers about 77 `ipcMain.handle` channels in one closure, each wrapped by `wrap(fn)` which catches errors and returns `{ error: err.message }`. There is no sender check and no per-channel argument schema: validation is hand-written inside each handler, so it varies.

## Rules
1. Expose one function per operation; never the raw `ipcRenderer`, never a generic "call any channel". (Already true: the allow-list.)
2. Validate arguments in main for every channel. Treat the renderer as untrusted even though it is the app's own UI.
3. Check the sender: compare `event.senderFrame.origin` with the app's own origin and refuse a null frame. Applies when more than one window or any remote content could exist; for a single local window it is cheap insurance (judgement).
4. Use `invoke`/`handle`. Never `sendSync` (it blocks the renderer).
5. Payloads must be plain, structured-cloneable data (objects, arrays, numbers, strings). No class instances.
6. Return `{ error }` instead of throwing: a thrown error reaches the caller as its message only.

## Shrink plan: a table-driven registry (judgement)
Replace 77 hand-written registrations by one list of entries `{ channel, input, handler }` and one function that applies, in order: the sender check, the input check, the handler inside `db.transaction` where it writes, and the `{ success | error }` wrapper. Generate the `ALLOWED_CHANNELS` set and the preload shorthand methods from the same list so a channel cannot be exposed without being registered (and `tests/unit/ipcParity` can check one list instead of scraping source text).
- Migrate one family at a time (products, then customers/suppliers CRUD, then orders). After each: tests green, no handler body logic changed.
- Keep the schema **explicit per channel**: a generic "any object" input drops the validation the registry exists to guarantee.
- Customer and supplier CRUD that is truly identical becomes one entry parameterised by table name taken from a fixed whitelist inside the code, never from renderer text.

## What must not be generalised
Invoice create/update, payments and anything with ledger side effects keep their own explicit handlers: their differences are business rules (identity, linked entries, status recalculation), and flags there are the wrong abstraction (Metz).

## Risks
Changing the result shape for existing channels breaks every caller; the registry keeps today's `{ success } | { error }` shape and changes nothing for the renderer. `tests/unit/ipcParity`, `invoiceStatus` and `ledgerIdentityGuard` read source text with regexes and break when files move: update them in the same slice, as an explicit EDIT.
