# Duplication and size in this app (measured, not guessed)

Contents: size table · known duplicates · where to start · rules for new code

Measured 2026-12-28 (re-checked 2026-12-29 by the senior-developer review: file sizes and counts below were true) from `git ls-files` and the 2026-12-27 backend audit (`ags-erp-knowledge/references/code-map.md`, the one place that holds counts). This table goes stale after the first clean-up: re-measure with `node .claude/skills/ags-code-craft/scripts/size-report.js` before relying on a number.

## Largest files (lines)
| File | Lines | Note |
|---|---|---|
| `src/modules/invoice/Invoice.jsx` | 2,293 | one page: form, add-item, payments, print |
| `ipcHandlers.js` | 1,866 | one closure, ~80 channels |
| `src/modules/quick-sales/CreateQuickSales.jsx` | 1,195 | add-item form copy |
| `src/modules/accounts/SupplierAccountDetail.jsx` / `BuyerAccountDetail.jsx` | 1,033 / 1,009 | near twins |
| `src/modules/orders/AddCustomerOrder.jsx` / `AddSupplierOrder.jsx` | 828 / 825 | ~95% identical |
| `main.cjs` | 713 | window, scheduler, print IPC |
| Customer / Supplier order lists | 506 / 505 | twins |
| Buyer / Supplier account lists | 488 / 476 | twins |
Totals: about 17.6k lines in `src/` (js/jsx/css), about 5k lines of tests.

## Twin pairs by the size script (2026-12-29, share of identical trimmed lines; a rough signal, not a verdict)
| Pair | Similar | Non-blank lines |
|---|---|---|
| `CustomerOrder` / `SupplierOrder` (lists) | 93% | 472 / 471 |
| `AddCustomerOrder` / `AddSupplierOrder` | 80% | 760 / 757 |
| `BuyerAccountDetail` / `SupplierAccountDetail` | 76% | 957 / 976 |
| `AddBuyerAccount` / `AddSupplierAccount` | 77% | 253 / 250 |
| `BuyerAccount` / `SupplierAccount` (lists) | 71% | 458 / 445 |
The raw line counts in the table above include blank lines; the script and the slice reports count **non-blank** lines (Invoice.jsx: 2,293 raw, 2,141 non-blank). The earlier "~95% identical" figure belongs to the order *handlers* in the 2026-12-27 audit, not to these screens, so a screen merge will leave more real differences than that figure suggests.

## Known duplicates
- Customer vs supplier: orders (screens and handlers), account lists and detail pages, ledger entry forms (`AddAccountEntry` / `AddSupplierAccountEntry`), CRUD handlers (`getAll`, `update`, `checkDependencies`, `bulkDeleteEntries`).
- Add-item form: copied in Invoice, Quick Sale and both order screens.
- 13 hand-written `<table>` pages with the same search, sort, page and highlight state; about 53 hand-rolled modal usages.
- Backend: document-number bump copied 5 times, order-item insert 4 times, paging boilerplate 4 times, notification message built in 3 places, transliteration in 2 copies (from the 2026-12-27 audit; re-verify when you start).
- Modals: the earlier "about 53" counted usages; `fixed inset-0` overlay blocks number 27 in `src/**/*.jsx` today. Say which you count.

## Where to start (judgement: payoff against risk)
1. Backend helpers that are pure and tiny (document-number bump, paging, order-item insert): safest, covered by the integration suite.
2. Customer/supplier order handlers and screens (largest identical block).
3. Shared list-page behaviour (search/sort/page/highlight) and one modal primitive, together with the UI cluster that touches them (look changes need the owner's approval first).
4. The accounts pages, then the add-item form.
5. `Invoice.jsx` last: biggest, most money logic; split by responsibility only after its behaviour is pinned.
The ledger layout "Jama | Maal side by side" is frozen: shrink the code behind it, never the layout.

## Rules for new code
New features reuse the shared pieces and the table/registry once they exist; if one does not exist yet, build the generic one the first time instead of the second copy. A new `Supplier*`/`Customer*` twin file, or a fifth copy of the add-item form, fails the code-craft checklist.
