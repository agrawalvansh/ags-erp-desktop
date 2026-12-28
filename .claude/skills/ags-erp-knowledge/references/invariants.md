# Invariants (a change must not break these)

Working summary of `.claude/CLAUDE.md` and `docs/migrations.md`. Verified against the code on 2026-12-28 (2.8.0). Cite the source when you rely on one.

## Architecture / IPC
- Renderer has no Node access. Everything goes through `window.api.invoke('<entity>:<action>', payload)`; **a channel not in `ALLOWED_CHANNELS` (`preload.js`) is rejected**. New channel = handler in `ipcHandlers.js` (wrapped in `wrap`) + allow-list entry + optional shorthand (skill `add-ipc-handler`). `tests/unit/ipcParity.test.js` checks the two lists agree.
- Handlers return `{ success: true, ... }` or `{ error: "msg" }`; `wrap` turns a thrown error into `{ error: err.message }`. **Every call site must check `.error`.** (Some handlers return the bare entity or an array; known inconsistency, being unified.)
- Multi-table writes go in `db.transaction(...)`. Foreign keys are ON. `verbose: console.log` on the DB is dev-only.

## Money (2.7.0, `shared/invoiceTotals.js`)
- Rates up to 2 decimals; quantities up to 3; line amount 3 dp; **invoice total rounded ONCE (half-up) in the backend**; the renderer never decides a stored total.
- Payments, ledger amounts, charges (packing/freight/riksha) and advances are **whole rupees**. Owner decision 2026-12-28: a decimal must be REFUSED with a message in the backend and in every amount box - never rounded, cut or dropped silently (supplier ledger included). Existing old rows are never rewritten.
- Money display: whole rupees, Indian grouping (`src/utils/formatMoney.js`); rates shown exactly (`formatRate`).

## Ledger
- **Linked entries are immutable** where they were created by an invoice or an order (an invoice's Maal row, an invoice payment, an order advance): edits/deletes are blocked in the handler AND the UI, with a pointer to the parent.
- **Ledger identity**: a manual entry is addressed by its row id + customer/supplier; an invoice's own ledger row by (invoice number AND customer). Never look a ledger row up by number alone. Two DB triggers (`shared/ledgerGuards.js`) are dropped and re-created at every start; edit them only there.
- Order advance is tied to its order by the remark text `Order <id>` (fragile; to be replaced by a `linked_order_id` column, migration v9, for BOTH customer and supplier).

## Invoice status
- `awaiting_payment -> partially_paid -> paid`, `overdue` from `payment_due_days`. **One rule**: `computeInvoiceStatus` (`shared/invoiceTotals.js`); `recalculateInvoiceStatus()` calls it after any payment/total change. Never set `status` directly.

## Documents and numbers
- Invoice/order/quick-sale ids come from `document_sequences` (`E-n`, `QS-n`, `O-C-n`, `O-S-n`); the counter only goes up, a number is never reused. A typed ledger number that a future invoice would receive is refused.
- Quick Sale -> Invoice: navigates with `{ fromQuickSale: { qsId } }` only; the Price List is never touched by a conversion; hand-typed/deleted-product lines become ad-hoc invoice lines (`is_temporary = 1`).
- Invoice Add Item -> Price List is an explicit choice (`planPriceListSync`): the tick-box decides whether `products` is written.

## Schema / migrations (`db.js`)
- Migrations are an append-only list; **v1-v7 are shipped and FROZEN** (hook + `.claude/hooks/frozen.json`); the next is **v8**. A new column goes in THREE places: the migration, `EXPECTED_SCHEMA`, the `CREATE TABLE`. A data-changing migration: own transaction, permanent backup, post-check that throws, tests incl. a real-copy rehearsal, `npm run report:prod-readiness` with 0 FAIL (rules 7-8 of `docs/migrations.md`).
- `document_sequences`, `notifications.reminder_key` (UNIQUE), soft-delete on `products` (`is_deleted`).

## Frontend conventions
- `savedRef.current = true` immediately before `navigate()` in any confirmed-delete flow.
- `isDirty` in Add*Account forms counts any populated create-mode field.
- Clear router `location.state` flags with `navigate(..., { replace: true, state: {} })`, not `window.history.replaceState` (6 legacy uses are listed in To-Do D6).
- Hash router; modules are lazy-loaded; dialogs have a focus trap (`src/utils/dialogFocus.js`).
- **Frozen layout**: the Maal and Jama tables on the customer and supplier detail pages stay side by side at every width (`tests/integration/ledger-layout.cjs`).
- Colours: today hard-coded hex (see `docs/design.md`); target = one tokens file.

## Environment safety
- Never write to the live DB (`%APPDATA%/ags-erp/erp.db`) or `docs/erp-PROD.db` (pristine copy of real data, git-ignored). `docs/erp.db` is hand-made test data. Tests build temporary databases.
- No git tags. No push without the owner's instruction.
