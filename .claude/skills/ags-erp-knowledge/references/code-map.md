# Code map (measured 2026-12-28)

## Backend (repo root)
| File | Lines | Role |
|---|---|---|
| `main.cjs` | 713 | Electron main: window, single-instance lock, hourly scheduler (daily jobs: quick-sale cleanup, notification scan, overdue refresh), print IPC, Marathi batch |
| `preload.js` | 193 | context bridge, `ALLOWED_CHANNELS`, shorthand methods, `on*` listeners |
| `ipcHandlers.js` | 1866 | ONE closure, ~80 channels `<entity>:<action>`; sections: products, customers, invoices, quick sales, customer ledger, orders (customer + supplier), suppliers + supplier ledger, notifications, auth |
| `db.js` | 526 | schema (`CREATE TABLE IF NOT EXISTS`), frozen `MIGRATIONS` (v7), `EXPECTED_SCHEMA`, validation, backup |
| `shared/` | | `invoiceTotals.js` (money + `computeInvoiceStatus`), `ledgerGuards.js` (DB triggers), `invoiceItemsAdhoc.js` + `invoiceLineMeta.js`, `customerDetails.js`, `settleInvoices.js`, `printPdf.js` |
| `scripts/` | | `prod-readiness-report.cjs`, `settle-invoices.cjs`, `packaged-smoke.cjs` |

Measured duplication in the backend (audit 2026-12-27): customer vs supplier orders ~95% identical (~150 lines); customer vs supplier CRUD (`getAll`, `update`, `checkDependencies`, `bulkDeleteEntries`); document-number bump copied 5x; order-item insert copied 4x; paging boilerplate copied 4x; notification message built in 3 places; transliteration in 2 copies. Missing indexes: `customer_order_items(order_id)`, `supplier_order_items(order_id)`, `*_jama_account(jama_remark)`, `supplier_maal_account(maal_invoice_no)`.

## Frontend (`src/`)
- `src/components/` (19 small shared: `DateInput`, `RateInput`, `WholeNumberInput`, `SelectDropdown`, `SearchableDropdown`, `FieldError`, `DeleteConfirmModal`, `NavigationWarningModal`, `PrinterSelectionModal`, `PaymentStatusBadge`, ...).
- `src/modules/`: `accounts/` (BuyerAccount, SupplierAccount lists ~480 lines each; *Detail pages ~1000 each; Add* forms), `invoice/` (Invoice.jsx 2293 lines), `quick-sales/` (CreateQuickSales 1195), `orders/` (lists ~505, Add* ~825), `priceList/`, `notifications/`.
- Every table is a hand-written `<table>` (13 files); list pages repeat the same search/sort/page/highlight state; ~53 hand-rolled modal usages; add-item form copied 4x (Invoice, Quick Sale, both orders).
- `src/utils/` (`formatMoney`, `dateUtils`, `productUtils` incl. `planPriceListSync`, `quickSaleToInvoice`, `pdfActions`, `dialogFocus`, ...), `src/hooks/` (`useDebounce`, `useGlobalShortcuts`, `usePdfActions`).

## Tests (`tests/`)
`unit/` 25 files (some read source text with regexes: `ipcParity`, `invoiceStatus`, `ledgerIdentityGuard` - they break if files move); `integration/` 20 files named mostly by change ticket (`chg026-...`); window suites listed in `commands.md`. No coverage number yet. Matrix: `docs/audit/test-matrix.md` (created in the test-suite phase).

## Protected paths (hooks)
Code (`src/`, `shared/`, `ipcHandlers.js`, `db.js`, `main.cjs`, `preload.js`, `package.json`, build/lint configs, `scripts/` except `check-harness.js`) editable only in stage `building` of the active change, with no owner gate pending and the approval recorded in `decisions.md`. Tests editable in `designed` / `test-planned` / `building` / `verified`; locked baseline (PRESERVE) tests read-only from `design-reviewed`. DB files and the live AppData folder never. Frozen migrations (and `safeAddColumn`) never. `.claude/hooks/**` and `settings.json` ask the owner (or follow the dated maintenance marker). `docs/`, skills, agents and `.delivery/` are free (status.md and locked-tests.txt are validated).
