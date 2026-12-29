# Duplication and size in this app (measured, not guessed)

Contents: size table · known duplicates · where to start · rules for new code

Measured 2026-12-28 from `git ls-files` and the 2026-12-27 backend audit (`.claude/skills/ags-erp-knowledge/references/code-map.md`). Re-measure before relying on a number; a size report script is planned (see the tracker) and will replace this table.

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

## Known duplicates
- Customer vs supplier: orders (screens and handlers), account lists and detail pages, ledger entry forms (`AddAccountEntry` / `AddSupplierAccountEntry`), CRUD handlers (`getAll`, `update`, `checkDependencies`, `bulkDeleteEntries`).
- Add-item form: copied in Invoice, Quick Sale and both order screens.
- 13 hand-written `<table>` pages with the same search, sort, page and highlight state; about 53 hand-rolled modal usages.
- Backend: document-number bump copied 5 times, order-item insert 4 times, paging boilerplate 4 times, notification message built in 3 places, transliteration in 2 copies.

## Where to start (judgement: payoff against risk)
1. Backend helpers that are pure and tiny (document-number bump, paging, order-item insert): safest, covered by the integration suite.
2. Customer/supplier order handlers and screens (largest identical block).
3. Shared list-page behaviour (search/sort/page/highlight) and one modal primitive, together with the UI cluster that touches them (look changes need the owner's approval first).
4. The accounts pages, then the add-item form.
5. `Invoice.jsx` last: biggest, most money logic; split by responsibility only after its behaviour is pinned.
The ledger layout "Jama | Maal side by side" is frozen: shrink the code behind it, never the layout.

## Rules for new code
New features reuse the shared pieces and the table/registry once they exist; if one does not exist yet, build the generic one the first time instead of the second copy. A new `Supplier*`/`Customer*` twin file, or a fifth copy of the add-item form, fails the code-craft checklist.
