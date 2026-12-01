# AGS ERP Desktop — Code Review Findings (Production-Readiness Audit)

> **Audit date:** 2026-10-24 · **Audited version:** 2.6.2 (status re-checked at 2.7.0 in §0) · **Method:** read-only static review of `db.js`, `ipcHandlers.js` (1,782 lines), `main.cjs`, `preload.js`, `src/**` (~16.5k lines), `package.json`, `vite.config.mjs`, `eslint.config.mjs`, `index.html`, plus `npx eslint .`, `npm audit`, `npm outdated`, and read-only queries against a **copy** of the owner's testing DB (`docs/erp.db` → scratchpad; never modified).
> **Scope decisions (owner):** authentication is out of scope · voice input / bill scanner are Phase 2 (not audited) · `docs/erp.db` is a testing DB (not a finding) · UI/UX consistency **is** in scope.
> **Reading coverage:** every file in the plan's *Critical files* list was read. Mirrored pairs (Buyer/Supplier detail, list, add-account; Customer/Supplier orders) were read in full for one side and compared to the other side with a normalised line diff; those findings say "both". `ListQuickSales.jsx` lines 200-430 and `AccountNotFound.jsx` were skimmed structurally (same list/pagination/not-found patterns as their siblings). `login.jsx` was reviewed for UI only.
> **Severity:** P0 blocker · P1 high · P2 medium · P3 low · Info. Status tags: **Confirmed** (provable from code/DB) · **Needs-runtime-check** (steps given).

---

## 0. Status at release 2.7.0 (November 2026)

The audit below was written on the 2.6.2 code. Every finding was re-checked against the 2.7.0 code (reading the code and the tests, not the change log alone).

| Status | Findings |
|---|---|
| **Fixed** | 15 |
| **Partly fixed** | 27 |
| **Open** | 41 |
| **Accepted** (owner decision / not applicable) | 4 |

**P0 / P1 (the 20 findings that decided the original NO-GO):** 9 fixed, 6 partly fixed, 3 open, 2 accepted by the owner. Both **P0** findings (A-01 invoice total, A-02 double save) are fixed, and so are the money / status / ledger-identity items of the original work packages WP0–WP2 that could lose or corrupt data.

**Verdict for 2.7.0: GO WITH CONDITIONS.** Conditions: (1) back up `erp.db` before installing and rehearse the upgrade on a copy (`docs/migrations.md`); (2) keep customer payment reminders switched **off** until the reminder scan is rewritten (A-09, CHG-031); (3) Electron 37 / `npm audit` clean-up is the first item of 2.8.0 (B-01); (4) the shop keeps its own regular copy of `erp.db` until in-app backups exist (C-01). E-03 (a line sold at another rate updates the Price List) and E-06 (the ledger balance follows the active filter) are **kept on purpose** — owner decisions. The open P1 items that can still annoy a user are A-09 (reminder scan, keep reminders off), E-08 (saving a product waits for the network when offline) and B-01 (Electron upgrade, 2.8.0) — all listed in `docs/To-Do.md` §5.

Release review (November 2026): three parallel reviewers read the whole diff against 2.6.2; the findings that were real are fixed with a test each and listed in `docs/RELEASE_NOTES_2.7.0.md` ("Fixed in the final release review"). Anything not fixed is in the table below or in `docs/To-Do.md`.

| ID | Status | Evidence (change, code, test) | What remains |
|---|---|---|---|
| A-01 | **Fixed** | CHG-001/011; `shared/invoiceTotals.js`; migrations v2–v4; `a01-invoice-totals.cjs`, `invoiceTotals.test.js` |  |
| A-02 | **Fixed** | Release review: single-flight guard + key-repeat ignored on Invoice, Quick Sale, both Orders; guarded by `releaseFrontendGuards.test.js` (source-level — the screens cannot be driven from the test runner; manual check N8 in `docs/testing.md`) |  |
| A-03 | **Fixed** | CHG-029: one `computeInvoiceStatus`; release review: daily job in `main.cjs` aligned, unused bulk handler removed; `invoiceStatus.test.js`, `chg029-prod-alignment.cjs` |  |
| A-04 | **Partly** | CHG-026 / release review R-03: customer edit/delete guards, row-id identity, DB triggers; `chg026-*.cjs`, `release-2.7.0-fixes.cjs` | Supplier handlers have no linked-order guard; customer bulk delete still removes linked payments; linkage still from remark text |
| A-05 | **Partly** | Release review R-04: bulk delete cascades and recalculates; "Delete Filtered" only offered while a filter is set | No type-to-confirm, no automatic backup, orders deleted in a non-atomic loop |
| A-06 | **Fixed** | Release review: reminder fields change only when sent; `release-2.7.0-fixes.cjs` A-06 |  |
| A-07 | **Fixed** | Release review: payments move with the invoice; `release-2.7.0-fixes.cjs` A-07 |  |
| A-08 | **Partly** | CHG-001/011/012/027: money validated on invoices, quick sales, orders, product prices; payment amounts; linked-invoice ownership | Manual ledger amounts, supplier handlers, required fields on customer / supplier create, `payment_type`, paging params, raw SQL error text |
| A-09 | **Open** | Deferred as CHG-031 | Scanner still decides "paid" by remark text — keep customer reminders off |
| A-10 | **Fixed** | CHG-012: `normalizeQty`, numeric `isDirty`; `quantity.test.js`, `chg012-orders.cjs` |  |
| B-01 | **Open** | Owner decision: ships on Electron 37, upgrade in 2.8.0 | Electron / electron-builder upgrade, `npm audit` |
| C-01 | **Partly** | Permanent backup before each data migration (`erp.db.backup-vN-<time>`) | No startup integrity check, no scheduled backup, no restore screen (CHG-030 deferred) |
| E-01 | **Partly** | Fixed: customer / supplier delete, product form (`must()`), Price List delete, invoice payment errors | About 15 call sites still ignore `{error}` (Invoice customer / product creation, Notifications, detail-page inline calls) |
| E-02 | **Fixed** | Release review (owner request): the saved invoice is loaded once per invoice number (and once more when the Price List arrives), not on every change of the product list; source guard `releaseFrontendGuards.test.js`; manual check N11 in `docs/testing.md` | |
| E-03 | **Accepted** | Owner decision (2026-11-30): selling at a different rate overwrites the Price List price on purpose | Behaviour kept; a toast tells the user |
| E-04 | **Fixed** | Release review: customer / supplier lists load the whole list (runtime-checked: 95 customers / 24 suppliers of the real 29 Nov copy all returned; `release-2.7.0-fixes.cjs`); Price List server paging + `products:locate` (CHG-005) |  |
| E-05 | **Fixed** | CHG-006: whole list printed with the screen's search and sort; `priceListPdf.test.js` |  |
| E-06 | **Accepted** | Owner decision (2026-11-30): the balance and the PDF follow the filter — this is the requirement | Behaviour kept |
| E-07 | **Partly** | CHG-004/009: shared whole-number and rate inputs on all forms but one | `AddSupplierAccountEntry` amount is a plain number box (decimals blocked) |
| E-08 | **Open** | — | Saving a product still waits for the network transliteration |
| A-11 | **Partly** | CHG-026: number clash check, reserved future numbers, triggers | No unique index; a blank manual number still consumes an invoice number |
| A-12 | **Open** | — | Customer still picked by exact name |
| A-13 | **Partly** | Daily scan removes orphaned notifications | Customer ids are `max+1`; some notifications linger until the next scan |
| A-14 | **Open** | — | Deleting an order from the list keeps its advance silently |
| A-15 | **Open** | — | Order ↔ payment link is still the remark text (needs `linked_order_id`) |
| A-16 | **Open** | — | Payment-type lists differ between pages |
| A-17 | **Accepted** | Test-DB only; the real shop database has none (checked) | Scanner rewrite is CHG-031 |
| A-18 | **Open** | — | Quick sales older than 30 days are still deleted daily |
| A-19 | **Open** | — | Status recalculation still runs after the transaction |
| A-20 | **Partly** | CHG-021: one date format and date box; local-date parsing in ledger filters | Handlers do not validate `YYYY-MM-DD` |
| A-21 | **Partly** | Products sort has a tiebreaker and valid columns | `customers:getAll` sort allow-list still wrong |
| A-22 | **Open** | — | Two diverging transliteration copies; the batch can store the English word |
| A-23 | **Open** | — | Opening an old product regenerates its code; Save forks it |
| B-02 | **Open** | — | No `sandbox`, CSP, navigation / window-open / permission handlers |
| B-03 | **Partly** | Release review: only a plain file name is used for the temp PDF | Fixed temp file name (same-name prints collide) |
| B-04 | **Open** | — | DB opens before the single-instance lock |
| B-05 | **Open** | — | No persistent log / diagnostics |
| B-06 | **Partly** | CHG-020b: Inter font bundled, no remote assets | Product names still go to the transliteration service |
| C-02 | **Partly** | Permanent dated backup per migration | Safety net still re-runs all migrations on any missing column; no newer-schema refusal |
| C-03 | **Open** | — | Money is REAL, no CHECK constraints |
| C-04 | **Open** | — | Unbounded reads, missing indexes (fine at shop size) |
| E-09 | **Fixed** | Release review: type check moved to an outer component; lint `rules-of-hooks` clean |  |
| E-10 | **Partly** | Price List fixed (CHG-005) | `window.history.replaceState` still used in 6 places (see To-Do D6) |
| E-11 | **Fixed** | Release review: Ctrl+N opens `/accounts/customers/add`; guard test |  |
| E-12 | **Fixed** | Release review: `savedRef` before navigate in 4 delete flows; create-mode `isDirty`; guard test |  |
| E-13 | **Partly** | `ListQuickSales`, `NotificationsPage` check arrays | Detail pages and lists still use `data || []` / `res.data || res` |
| E-14 | **Open** | — | Deleting a payment has no confirmation |
| E-15 | **Open** | — | Reminder copy contradicts the scanner |
| E-16 | **Partly** | CHG-005: delete refetches the current page | F5 still reloads the window |
| E-17 | **Fixed** | `eslint.config.mjs` (JSX-aware); `npm run lint` = 0 errors | 29 `exhaustive-deps` warnings kept (To-Do D7); no CI gate yet |
| E-18 | **Open** | — | Dead inline-edit code in both detail pages |
| E-19 | **Open** | — | Client-side paging of whole tables (fine at current size) |
| E-20 | **Partly** | Shared date / money helpers | PDF font registration copied per PDF; no shared PDF kit |
| F-01 | **Partly** | New shared parts: calculation summary, output preferences, field error, rate / whole-number inputs, PDF actions | Add-item form ×4, pagination, status chips still duplicated |
| F-02 | **Open** | — | `ipcHandlers.js` still one closure |
| F-03 | **Partly** | `shared/**/*` is packaged | Stale `asarUnpack`, ISC licence field, relative icon path, no signing / update path |
| F-04 | **Fixed** | `npm test` (unit) + `test:integration:*`; `docs/testing.md` |  |
| G-01 | **Open** | Owner: colours kept for now | Generic palette classes remain |
| G-02 | **Partly** | CHG-021: one date format; `formatMoney.js` | A few local money formatters remain |
| G-03 | **Partly** | CHG-021: focus trap / return focus app-wide | Esc / backdrop can cancel while deleting; unsaved-changes dialog order; many hand-rolled modals |
| G-04 | **Open** | Owner: colours kept for now | Low-contrast greys remain |
| G-05 | **Partly** | CHG-021: labels, names, `role="switch"`, reduced motion; `a11yGuard.test.js` | Dropdown keyboard model, contrast |
| G-06 | **Open** | — | Ctrl+F / P / F5 swallowed on pages without a handler; "Estimate" wording |
| G-07 | **Partly** | Shared printer modal and PDF actions | Add-item form, pagination, not-found screens, status chips duplicated |
| A-24 | **Open** | — | Invoice time re-stamped on every save |
| A-25 | **Open** | — | Junk products from `ensureProduct` |
| A-26 | **Partly** | CHG-027: one rate input rule | Product form still rejects selling ≤ cost |
| A-27 | **Open** | — | Hyphens replaced in product names on load |
| A-28 | **Open** | — | Next-id preview can go stale; counters never reuse numbers |
| A-29 | **Partly** | Whole-rupee money; v5 refreshed amounts | Notification text rounding differs between code paths |
| B-07 | **Open** | — | AppUserModelId, before-quit DB close, min window size |
| B-08 | **Open** | — | Temp PDF deleted after 30 s even if still printing |
| C-05 | **Open** | — | Quick-sale cleanup uses UTC date |
| C-06 | **Open** | — | `IN (?,…)` lists not chunked |
| D-01 | **Partly** | CHG-008: no popup when offline | Batch runs every launch / hour, word by word |
| E-21 | **Open** | — | Refs read during render ("Adding…" label) |
| E-22 | **Open** | — | Dead print CSS, exported `Layout`, GST field, `VoiceInput` line in design.md |
| E-23 | **Open** | — | Post-delete 500 ms navigation timer not cleaned up |
| E-24 | **Partly** | CHG-021: labels on the calculator | Negative subtotals allowed |
| E-25 | **Open** | — | Delete-account copy mentions "drafts" |
| G-08 | **Open** | — | Layout archetype drift, no minimum window size |
| G-09 | **Open** | — | Toast / status copy not unified |
| G-10 | **Open** | — | No unsaved-changes guard on the product form |
| G-11 | **Open** | — | Terminology drift (Estimate / Invoice, Maal / Jama) |
| I-01 | **Accepted** | Owner decision: `docs/erp.db` is a tracked test database |  |
| I-02 | **Open** | — | `design.md` still lists `VoiceInput.jsx` |
| I-03 | **Fixed** | `.claude/CLAUDE.md` corrected (counters never reuse, ~80 handlers); `docs/To-Do.md` exists |  |

*(Sections 1–5 below are the original audit text, kept unchanged as the record of what was found on 2.6.2. Where they contradict the table above, the table is current.)*

---

## 1. Executive Summary

**Verdict: NO-GO for production reliance until the 2 P0 items and the money/data-safety P1 items (WP1–WP3 below) are fixed. After those, GO-WITH-CONDITIONS** (backup feature, Electron upgrade, validation layer).

The architecture is sound (context isolation, exact 78/78 IPC allow-list, parameterised SQL, transactions on multi-table writes, FK enforcement, schema validation). The risk is concentrated in three places: **(1) money logic is implemented three different ways** (screen/PDF vs. database vs. background jobs), **(2) data-safety guards live only in the React UI** while the IPC handlers accept anything, and **(3) silent failures** (results ignored, no double-submit guard, no backup). The test-DB evidence shows these are not theoretical: 10 of 56 invoices carry a fractional total that the UI/PDF rounds differently, 10 of 56 have a status that contradicts their payments (one fully-paid invoice is marked *overdue*), and one product's Marathi name is just its English name.

| Severity | Count |
|---|---|
| P0 Blocker | 2 |
| P1 High | 18 |
| P2 Medium | 44 |
| P3 Low | 20 |
| Info / Verified-good | see §4 |

**Top-10 risks (fix order):**
1. A-01 Invoice total shown/printed rounded, stored unrounded → ledger ≠ printed bill.
2. A-02 No in-flight guard on Save → double-click / held Ctrl+S creates duplicate invoices/orders/quick-sales (and double payments).
3. C-01 No backup/restore/integrity strategy for the only copy of the business data.
4. A-05 "Delete Filtered" can wipe a customer's entire ledger with one confirm.
5. A-04 Linked-entry protection is UI-only; server handlers (esp. supplier side and `customers:maalUpdate`) accept direct edits.
6. A-03 Invoice status engine: float epsilon + three divergent overdue implementations.
7. E-01 26 call sites ignore `{error}` results → false "saved/deleted" toasts.
8. E-02 / E-03 Editing an invoice can discard unsaved edits (products re-fetch) and silently rewrites catalog prices.
9. A-06 Editing a customer/supplier silently turns **off** its payment reminders.
10. B-01 Electron 37 is out of support; 34 `npm audit` findings.

**Riskiest files:** `ipcHandlers.js` (money + guards), `Invoice.jsx` (state races, 2,437 lines), `main.cjs` (divergent overdue/transliteration logic), `BuyerAccountDetail.jsx` / `SupplierAccountDetail.jsx` (bulk delete, filtered totals), `BuyerAccount.jsx` / `SupplierAccount.jsx` (pagination), `PriceList.jsx` (truncated/rounded PDF).
**Most duplicated pair:** `CustomerOrder.jsx` ↔ `SupplierOrder.jsx` (≈96 % identical), `AddCustomerOrder.jsx` ↔ `AddSupplierOrder.jsx` (≈88 %), `BuyerAccountDetail.jsx` ↔ `SupplierAccountDetail.jsx` (≈88 %).

**Test-DB evidence used (copy of `docs/erp.db`, read-only):** 213 products · 13 customers · 7 suppliers · 56 invoices · 74 customer maal / 61 jama rows · `journal_mode=delete` · `integrity_check=ok` · no orphan jama, no maal≠invoice totals, no text-typed amounts.

---

## 2. Findings

### P0 — Blockers

#### A-01 · Invoice grand total: screen/PDF rounded, database unrounded — **Confirmed**
- **Where:** `Invoice.jsx:561-571` (`calculateGrandTotal` → `Math.round`), `Invoice.jsx:1153-1161` (sends `grand_total` in payload), `ipcHandlers.js:752-753` and `:502-503` (backend **ignores** payload total and recomputes `itemsTotal + packing + freight + riksha`, no rounding), `generateInvoicePDF.js:318-336,350` (prints rounded Grand Total but `Pending` from backend `balance_due`).
- **Evidence:** `const grandTotal = itemsTotal + parseFloat(packing) + parseFloat(freight) + parseFloat(riksha)` (stored as `invoices.grand_total` **and** `customer_maal_account.maal_amount`). UI: `const roundedTotal = Math.round(subtotal)`.
- **Failure scenario:** Items total ₹12,435.50 → bill and PDF say **₹12,436**; ledger/maal says **₹12,435.50**. Customer pays the printed ₹12,436 → ₹0.50 over-credit; customer pays ₹12,435 (rounded-down invoices, e.g. E-6 2576.40 → printed 2576) → ₹0.40 pending forever, status `partially_paid`, reminder/notification for ₹0.40. DB shows it today: **E-6, E-19, E-23, E-26, E-36, E-1019…E-1024 (10/56) have fractional totals**. The PDF can show `Grand Total ₹1,235` next to `Pending ₹999.56`.
- **Fix:** one shared pure module `calcInvoiceTotals({items, packing, freight, riksha})` used by renderer, handlers and PDF; backend authoritative; define the policy once (recommended: items summed in integer paise, `grand_total = round(subtotal)` stored together with a stored `round_off`), persist the rounded value to `invoices.grand_total` **and** the maal row, and make the PDF read stored values. Add a migration to recompute `grand_total`/`maal_amount` for existing invoices (with backup).
- **Effort:** M · **Verify:** unit tests for `.5` boundaries; create invoice 12,435.50 → UI total == DB total == PDF total == ledger; pay printed amount → status `paid`.

#### A-02 · No in-flight guard on Save → duplicate documents — **Confirmed by code** (reproduce: hold Ctrl+S)
- **Where:** `Invoice.jsx:1087-1118,1149-1213,1216-1229,2371-2378`; `AddCustomerOrder.jsx:403-423,445-458,793-800`; `AddSupplierOrder.jsx` (same); `CreateQuickSales.jsx:619-678,680-693,1141-1148`. `grep isSaving|savingRef|isSubmittingRef` over these files → **no matches** (guards exist only for *Add Item* and *Add Payment*).
- **Evidence:** `onClick={handleSave}` with no `disabled`; Ctrl+S handler calls `handleSaveRef.current()` on every `keydown`, including auto-repeat; `currentInvoiceId` is only set **after** the awaited IPC returns.
- **Failure scenario:** double-click "Save & Confirm" or hold Ctrl+S on a new invoice → two `invoices:create` calls in flight, both see `currentInvoiceId === ''` → invoices `E-1030` and `E-1031`, two maal ledger rows, two initial-payment jama rows (customer double-debited, payment double-credited). Same for orders (duplicate advance payment) and quick sales.
- **Fix:** `isSavingRef` + `isSaving` state (disable button, ignore `e.repeat`), and enforce idempotency server-side (client-generated request key stored in `app_state`, or reject create when an identical payload arrived within N seconds). Extract a `useSubmitGuard()` hook.
- **Effort:** S · **Verify:** hold Ctrl+S 3 s on a new invoice → exactly one invoice.

---

### P1 — High

#### A-03 · Invoice status engine is inconsistent (float epsilon + 3 implementations) — **Confirmed (DB evidence)**
- **Where:** `ipcHandlers.js:31-113` (`recalculateInvoiceStatus`: `total_paid >= grand_total`, no tolerance; unpaid-only overdue), `ipcHandlers.js:942-1052` (`refreshOverdueStatuses`: pass-1 only `awaiting_payment`; **pass-2 resets overdue → `awaiting_payment` even if payments exist**), `main.cjs:237-295` (`runOverdueRefresh`: marks `partially_paid` as overdue; `(grand_total - paid) > 0`).
- **Evidence (test DB):** `E-1020`: total `32020.800000000003`, paid `32020.8` → status **`overdue`** (a fully-paid invoice; epsilon `3.6e-12 > 0`, ₹0 overdue notification). `E-1017`: partially paid ₹4,000 of ₹8,900 → `overdue`. `E-19`, `E-13`, `E-16`, `E-17`, `E-21`, `E-24`, `E-28`: payments recorded, status `awaiting_payment`; `E-15`: paid 3,400 of 2,600, status `awaiting_payment`. **10/56 invoices disagree with the documented lifecycle.** Some may be legacy rows, but E-1017/E-1020 are produced by current code paths.
- **Fix:** one `computeStatus({grand_total, total_paid, due_days, reminder, today})` pure function (integer paise, tolerance 0), used by the handler, the bulk refresh (SQL on integer-paise columns) and `main.cjs`; pass-2 must recompute (`paid`/`partially_paid`/`awaiting_payment`), and decide explicitly whether `partially_paid` can be `overdue`. Add a one-off repair migration that recomputes all statuses.
- **Effort:** M · **Verify:** table-driven unit test (paid exactly, +0.01 over, 0 total, partial, due-date boundary); re-run the audit query → 0 mismatches.

#### A-04 · Linked-entry protection exists only in the UI — **Confirmed**
- **Where (server gaps):** `customers:txnUpdate` (`ipcHandlers.js:1293-1311`, no linked check), `customers:maalUpdate` (`:1213-1236`, rewrites `invoices.grand_total/invoice_date/remark` and **renames `maal_invoice_no`**, no guard, no status recalc), `customers:bulkDeleteEntries` (`:370-399`, deletes invoices and any jama ids supplied), **all supplier handlers** `suppliersMaal:*`, `supplierTransactions:*`, `suppliers:bulkDeleteEntries` (`:1584-1657`, no guard for `Order <id>` advance payments). Guards that do exist server-side: `customers:maalDelete`, `customers:txnDelete`.
- **Failure scenario:** any renderer bug/typed URL (`#/accounts/suppliers/AGS-S-1/edit/jama/7`) edits or deletes a supplier order's advance payment → order shows ₹0 advance while ledger changed; `maalUpdate` on an invoice-linked row changes `grand_total` so it no longer equals Σ items and status is stale.
- **Also:** linkage is inferred from **remark text** (`startsWith('Order ')`, `'Invoice '`, `jama_remark = 'Order O-C-5'`), so a manual entry typed "Order sample" is "linked" and a custom-remark linked payment is "unlinked" (test DB: 2 linked payments have remarks `red`, `es`). `customers:txnGet` does not even return `linked_invoice_id`.
- **Fix:** add `linked_order_id` (and expose `linked_invoice_id` in `txnGet`); enforce guards in handlers for **update and delete on both customer and supplier sides** and in bulk delete; stop deriving linkage from remark text.
- **Effort:** M · **Verify:** call each channel directly with a linked id → `{error}`.

#### A-05 · "Delete Filtered" can destroy a whole ledger — **Confirmed**
- **Where:** `BuyerAccountDetail.jsx:406-450,995-1004,1166-1210` (+ supplier twin); `ipcHandlers.js:370-399`.
- **Evidence:** the button appears whenever the filter panel is open and rows exist — **even with no filter set** — and deletes `maalData`/`jamaData` = every row. Linked invoices are hard-deleted (`invoice_items`, `invoices`) and jama rows by id; order rows are deleted one-by-one first (non-atomic: a failure on order #3 leaves #1–#2 deleted and the rest untouched). No `recalculateInvoiceStatus`, no notification cleanup, no type-to-confirm; the modal says only "all currently visible entries".
- **Fix:** disable unless a date range/search is active; show counts of invoices/orders/payments separately; require typing the customer name or "DELETE"; run everything in one server transaction (new `customers:deleteEntries` that applies the A-04 guards and recalculates); write an automatic backup (C-01) before bulk delete.
- **Effort:** M

#### A-06 · Editing a customer/supplier silently disables payment reminders — **Confirmed**
- **Where:** `ipcHandlers.js:348-353` and `:1563-1568`: `.run(name, address, mobile, reminder_enabled ? 1 : 0, reminder_days || 0, id)`. Callers that omit the fields: `AddBuyerAccount.jsx:103`, `AddSupplierAccount.jsx:101`, `Invoice.jsx:1123-1128` ("Update Customer Profile? → Yes").
- **Failure scenario:** user fixes a mobile number → `reminder_enabled=0, reminder_days=0` → daily scanner and overdue marking stop for that customer; no message. (Test DB: 6/13 customers have reminders on.)
- **Fix:** handler must only update provided columns (`COALESCE(?, col)` / build SET list) or require the fields; add test.
- **Effort:** S

#### A-07 · Changing the customer of an existing invoice leaves payments on the old customer — **Confirmed**
- **Where:** `ipcHandlers.js:490-537` (updates `invoices.customer_id` and the maal row, not `customer_jama_account.customer_id` of linked payments); `Invoice.jsx:1750-1795` (customer search stays editable when `!isNewInvoice`).
- **Failure scenario:** invoice moved from customer A to B; its payments still credit A → A's balance negative, B's too high, `invoices:addPayment` ownership check later fails. (Orders handle this correctly: payment customer is updated.)
- **Fix:** lock the customer field once an invoice has payments, or update linked jama rows in the same transaction.
- **Effort:** S

#### A-08 · Handlers accept invalid numbers/strings (no validation layer) — **Confirmed**
- **Where:** `invoices:create/update` (quantity/price/packing not validated; `parseFloat('')` → `NaN` stored as NULL), `customers:txnCreate/txnUpdate/maalCreate/maalUpdate`, `supplierTransactions:*`, `suppliersMaal:*` (`amount == null` is the only check; **negative/zero/`''`** accepted), `customers:create`/`suppliers:create` (no required-field check → raw SQLite error text), `products:create/update`, `payment_type` free text, `txnCreate.linked_invoice_id` not verified to exist/belong to customer, `limit/page` unvalidated (`limit:-1` ⇒ unlimited).
- **Evidence:** inline-edit code path (`BuyerAccountDetail.jsx:659-664`) sends `amount: editDraft.maalAmount` (a string) — an empty string passes `amount == null` and is stored as TEXT `''`; `UPDATE invoices SET grand_total = ''` follows for linked rows.
- **Fix:** one `validate(schema, payload)` helper per handler (type, finite, > 0, max, enum, max length); return `{error: 'Amount must be greater than 0'}`; sanitise error messages (no SQL text).
- **Effort:** M · **Verify:** fuzz table of bad payloads per channel.

#### A-09 · Notification scanner decides "paid" by remark text — **Confirmed (logic) / Needs-runtime-check (UI)**
- **Where:** `main.cjs:104-127` (join on `jama_remark = 'Invoice ' || maal_invoice_no`), cleanup `main.cjs:186-200` (groups by `(linked_invoice_id, jama_remark)` so split payments with different remarks never sum), supplier side `main.cjs:148-171`.
- **Failure scenario:** `invoices:addPayment` stores `remark || 'Invoice <id>'`; a payment with custom remark (test DB has such rows) → scanner sees ₹0 paid → creates "₹<full amount> still pending" for an invoice already (partly) paid and fires an OS toast; cleanup removes it, next day it is recreated (churn). Message amount ignores partial payments.
- **Fix:** use `linked_invoice_id` (customers) and a `linked_order_id`/`maal` link (suppliers); sum per invoice.
- **Effort:** M

#### A-10 · Order quantity precision loss — **Confirmed**
- **Where:** `AddCustomerOrder.jsx:317` loads `parseFloat(item.quantity).toFixed(2)` (add uses 3 dp); `AddSupplierOrder.jsx` adds with `quantity.toFixed(2)`; inputs allow `step="0.001"`.
- **Failure scenario:** order for 0.125 kg → opens as `0.13`, `isDirty` is immediately true, Save writes 0.13 (silent change); supplier order 0.125 saved as 0.13. (Test DB has 14 fractional invoice quantities, 0 fractional order quantities so far.)
- **Fix:** use 3 dp consistently (or a shared `normaliseQty()`); compare numerically in `isDirty`.
- **Effort:** S

#### B-01 · Electron 37 out of support; 34 `npm audit` findings — **Confirmed**
- **Evidence:** `npm outdated`: electron 37.10.3 → latest 45.0.0 (Electron supports the 3 newest majors); `npm audit`: 34 (1 critical, 28 high, 3 moderate, 2 low): `tar` ×8 via `electron-builder@24` (build-time), `vite` 6.4.1 (dev-server file read/path traversal — dev only), `react-router-dom` 7.8.0 (XSS/open-redirect advisories, mostly SSR/framework mode — low real exposure in a hash-router desktop app), `tmp`, `launch-editor`, direct `electron`/`electron-builder` majors.
- **Fix:** upgrade Electron to a supported major (test native `better-sqlite3` ABI, `node-pdf-printer`), `electron-builder` 24→26, `npm audit fix` for vite/react-router/tmp; re-run `npm audit` and keep it in CI.
- **Effort:** M

#### C-01 · No backup, restore or integrity strategy — **Confirmed**
- **Where:** `db.js:402-438` (only a `.pre-migration` copy, **deleted after a successful migration**), no startup `PRAGMA integrity_check`, no scheduled/rolling backup, no user-visible backup/restore/export, DB in `%APPDATA%` (may be OneDrive-redirected in enterprise profiles).
- **Failure scenario:** disk fault, accidental "Delete Filtered" (A-05), bad migration → unrecoverable loss of the shop's only ledger.
- **Fix:** on every start (and daily) `VACUUM INTO`/online-backup to `userData/backups/erp-YYYY-MM-DD.db` keeping N=14; backup before bulk deletes and migrations (keep, don't delete); Settings → *Backup now / Restore / Open backup folder*; `PRAGMA integrity_check` at startup with a friendly recovery dialog. Consider `journal_mode=WAL` + `synchronous=NORMAL` + `busy_timeout=5000` (note: default rollback journal with `synchronous=FULL` is already crash-safe; WAL is an improvement, not a fix).
- **Effort:** M

#### E-01 · 26 call sites ignore `{error}` results (false success) — **Confirmed**
`wrap()` converts exceptions to `{ error }`, so `try/catch` never fires. Sites that discard the result entirely: `AddBuyerAccount.jsx:104,121`, `AddSupplierAccount.jsx:101,118`, `BuyerAccountDetail.jsx:230,253`, `SupplierAccountDetail.jsx:207,229`, `Invoice.jsx:847,869,894,916,1050,1123`, `NotificationsPage.jsx:37,45,55,63,73`, `AddPriceListProduct.jsx:124,125,133,142,157`, `PriceList.jsx:162`.
- **Impact:** "Customer added successfully" + navigate on a UNIQUE/FK failure; customer-delete from the edit page toasts success while the FK blocks it; `Invoice.jsx` shows "New customer created"/"New product added" then the invoice save fails with a raw `FOREIGN KEY constraint failed`; price-list "edit with new code" can create the new product, fail to archive the old, and still toast success.
- **Fix:** thin `api.call(channel, payload)` wrapper that throws on `.error` (or returns `[err, data]`) used everywhere; ESLint rule/grep in CI for bare `await window.api`.
- **Effort:** M

#### E-02 · Editing an invoice can discard unsaved edits — **Confirmed by code; Needs-runtime-check**
- **Where:** `Invoice.jsx:630-722` (load effect depends on `[invoiceNo, products]` and overwrites `invoiceItems`, header fields and dirty baseline), `Invoice.jsx:859-929` (every price/packing/new-product sync calls `setProducts(updatedProducts)` → new array identity).
- **Failure scenario:** open invoice E-12, add a new/changed product → `setProducts` → effect refetches the invoice from DB and replaces `invoiceItems` (the line just added vanishes; remark/packing edits revert); also on first open the load runs twice (products `[]`, then loaded).
- **Fix:** load invoice once per `invoiceNo`; resolve product display fields in a separate memo; don't refetch on `products`.
- **Repro:** open any saved invoice → add an item whose rate differs from the catalog → observe item list reload.
- **Effort:** S

#### E-03 · Selling an item silently rewrites catalog prices (including historical rates) — **Confirmed**
- **Where:** `Invoice.jsx:884-911` (and name/size branch `:831-883`): any difference between the line rate/packing and the catalog calls `products:update` (new `updated_at`).
- **Failure scenarios:** (a) one-off discount changes the catalog price for all future sales; (b) editing quantity on a **6-month-old** invoice line compares the old rate with today's catalog and writes the old rate back to the catalog.
- **Fix:** ask ("Update price list to ₹X?") or only sync when the user ticks a box; never sync when editing a saved invoice.
- **Effort:** S

#### E-04 · Customer/Supplier list pages: server pagination + client re-pagination — **Confirmed by code** (invisible on the 13-customer test DB)
- **Where:** `BuyerAccount.jsx:37-66,142-159` and `SupplierAccount.jsx` (identical): request `{page, limit:25}` from `customers:getAll`, then filter/sort/slice the **already-paged 25 rows** again; `filteredCount = filteredBuyers.length` (≤25) so `totalPages = 1`, pager hidden, `totalBuyers` state unused; page 2 would be `slice(25)` of 25 rows → "No customers found".
- **Impact:** with > 25 customers/suppliers, rows 26+ are unreachable except via search or "All"; sorting sorts only the visible 25; return-from-detail page jump cannot work — **this is the root cause of the "pagination after edit" item in CLAUDE.md** (same hybrid pattern in `PriceList.jsx:105-146`).
- **Fix:** choose one model. For < 10k rows, fetch all once and paginate client-side; or fully server-side with `total`, `ORDER BY` allow-list + stable tiebreaker, and a `getPositionOf(id)` endpoint for return-to-row.
- **Effort:** M

#### E-05 · Price List print/PDF is truncated and rounded — **Confirmed**
- **Where:** `PriceList.jsx:216-221` passes `filteredProducts` (= the current page: 25 rows by default) to `generatePriceListPDF`; `generatePriceListPDF.js:128` `formatIndian(item.sellingPrice, 0)` prints ₹12.50 as **13**; header says "Total Products: 25".
- **Fix:** fetch the full (filtered/sorted) list via a dedicated `products:getForPrint`; print selling price with the same 2-dp rule as the screen.
- **Effort:** S

#### E-06 · Ledger totals and PDF "Balance" are computed from *filtered* rows — **Confirmed**
- **Where:** `BuyerAccountDetail.jsx:341-359` (`maalTotal/jamaTotal/grandTotal` from `filteredData`), summary cards `:818-838`, `generateLedgerPDF` (`:566-567` "Balance Receivable"); supplier twin ("Balance Owed/Payable").
- **Failure scenario:** type "E-12" in the filter or set a date range → the headline **Balance Receivable** becomes that subset; printed ledger PDF labels a period-only figure "Balance Receivable" with no opening balance.
- **Fix:** compute true balance from all entries (or server-side), show period totals separately with an "Opening balance" row in the PDF.
- **Effort:** S

#### E-07 · Money inputs in `<form>` without `step` — **Needs-runtime-check**
- **Where:** `AddAccountEntry.jsx:341`, `AddSupplierAccountEntry.jsx:279`, `AddPriceListProduct.jsx:319,344` (`type="number"`, default `step=1`, form has no `noValidate`).
- **Expected failure:** Chromium blocks submit for `12.50` ("nearest valid values are 12 and 13"), so paise amounts / prices cannot be saved on these forms. **Run:** Add Jama entry → amount `100.50` → Save.
- **Fix:** `step="0.01"` (or `inputMode="decimal"` text input + parse) on every money input; one `<MoneyInput>`.
- **Effort:** S

#### E-08 · Saving a product blocks on network transliteration — **Confirmed**
- **Where:** `ipcHandlers.js:210-238,245-281` (`await transliterateToMarathi(name)` inside the handler despite the "non-blocking" comment); `:154-208` sequential `fetch` per word, 5 s timeout each.
- **Impact:** offline / blocked network ⇒ each word may take 5 s; a 5-word name freezes "Save product" (and Invoice's new-product flow) for ~25 s. Product names are also sent to an undocumented Google Input Tools endpoint.
- **Fix:** return immediately and enqueue transliteration (the hourly job already exists); show a toast only on completion.
- **Effort:** S

---

### P2 — Medium

| ID | Area | Finding | File:line | Fix | Effort |
|---|---|---|---|---|---|
| A-11 | Ledger | `customers:maalCreate` accepts a free-text invoice number that can equal a real invoice id; `maal_invoice_no` is used as a key in `UPDATE/DELETE … WHERE maal_invoice_no=?` (multi-row). Also consumes an `E-n` number when blank. | `ipcHandlers.js:1190-1252` | unique index on `maal_invoice_no` (per customer) + reject collisions; separate manual-entry numbering | S |
| A-12 | Ledger | Customer picked by **exact name** (first match); dropdown shows names only → duplicate names post to the wrong ledger. | `Invoice.jsx:1754-1769`, `AddCustomerOrder.jsx:639-643` | show mobile/ID, require explicit selection | S |
| A-13 | Ledger | Deleting a customer/invoice leaves notifications (`customer:maal:<id>` keys); ids are re-issued as `max+1` (`AGS-C-n`) so old notifications can attach to a new customer. | `ipcHandlers.js:364-367,802-829`; `Invoice.jsx:1043-1048` | delete notifications in same txn; never reuse ids | S |
| A-14 | Orders | Deleting from the **list** page keeps the advance payment (no prompt); the detail page asks. | `CustomerOrder.jsx:168-186` vs `AddCustomerOrder.jsx:425-443` | same dialog everywhere | S |
| A-15 | Orders | Order↔payment link = remark text `Order <id>` (`WHERE jama_remark = ?`). | `ipcHandlers.js:633-647,681-700` | `linked_order_id` column | M |
| A-16 | Data | Payment-type vocabulary drift: Invoice/AddAccountEntry `Cash/UPI/Transfer/RTGS`, orders `Cash/UPI/Bank/Cheque`, DB contains `Bank Transfer` (8) and `Cheque` (7). | `Invoice.jsx:408`, `AddCustomerOrder.jsx:236` | one enum in a shared constants file + migration | S |
| A-17 | Data | 27/56 test-DB invoices have **no** `customer_maal_account` row (legacy?) — the customer reminder scanner joins maal rows so they never remind. | `main.cjs:104-127` | **Needs-runtime-check**: confirm origin; backfill maal rows | S |
| A-18 | Retention | Quick sales older than 30 days are **hard-deleted** daily (financial records, no export). | `main.cjs:59-88` | make retention configurable, export/archive before delete | S |
| A-19 | Atomicity | `recalculateInvoiceStatus` (status UPDATE + notification writes) runs **after** the create/update/addPayment transactions. | `ipcHandlers.js:533-536,793-796,862` | call inside the transaction | S |
| A-20 | Dates | Dates are free `TEXT`; SQL `date(invoice_date,'+N days')` silently returns NULL for any non-ISO value; PDFs/notifications parse `new Date('YYYY-MM-DD')` (UTC). Test DB: all ISO today. | `ipcHandlers.js:961`, `generateInvoicePDF.js:35-47` | validate `YYYY-MM-DD` in handlers; format via one helper | S |
| A-21 | IPC | `customers:getAll` sort allow-list contains non-columns (`phone`,`email`,`gstin`) and omits `mobile` → SQL error / silently ignored; products sort has no tiebreaker (unstable pages) and is case-sensitive/non-natural (regression vs client `sortProducts`). | `ipcHandlers.js:131-136,316-321` | fix list; `ORDER BY …, code` | S |
| A-22 | i18n | `main.cjs` batch stores the **English word** as Marathi when a fetch returns non-OK (`return word`) and still sets `marathi_status='transliterated'` (test DB: `copper-jug-1-no.` → "Copper Jug"). Logic is duplicated in `ipcHandlers.js` (which handles it correctly). | `main.cjs:348-379` vs `ipcHandlers.js:154-208` | one shared module; only save when ≥1 word transliterated | S |
| A-23 | Products | Product code logic mismatch: `generateProductCode` keeps trailing `.` and `/`, `normalizeProductCode` strips `.` but not `/`; test DB has `copper-jug-1-no.`. Opening an old product in edit mode regenerates its code and "Save" forks it (create new + archive old). | `productUtils.js:25-63,40-47`; `AddPriceListProduct.jsx:44-49,117-126` | single normaliser; keep original code on edit unless name/size actually changed and user confirms | M |
| B-02 | Electron | `webPreferences` lacks `sandbox:true`; no CSP in `index.html`; no `setWindowOpenHandler`/`will-navigate`/permission handlers. | `main.cjs:471-482`, `index.html` | add all four (content is local-only so CSP `default-src 'self'` is easy) | S |
| B-03 | IPC | `print:pdf` uses renderer-supplied `fileName` in `path.join(tmpdir, fileName+'.pdf')` (`..\\` escapes tmp; `unlink` after 30 s deletes whatever was written); same name ⇒ concurrent prints collide. | `main.cjs:431-457` | `path.basename`, random temp dir, unlink on completion | S |
| B-04 | Lifecycle | `require('./db')` (migrations, backup copy, seeding) runs **before** `requestSingleInstanceLock()` → a second instance can touch the DB during an upgrade. | `main.cjs:5-35` | take the lock first | S |
| B-05 | Observability | No `uncaughtException`/`unhandledRejection` handlers, no persistent log; prod `ErrorBoundary` hides details; users cannot send diagnostics. | `main.cjs`, `ErrorBoundary.jsx:8-10` | rotating log in `userData/logs`, "Copy diagnostics" button | M |
| B-06 | Privacy | Inter loaded from Google Fonts (`index.css:2`); product names sent to Google Input Tools. App claims 100 % offline. | `index.css:2`, `main.cjs:350` | bundle font; make transliteration opt-in | S |
| C-02 | Migrations | Safety net resets `schema_version` to 0 on **any** missing column and re-runs all migrations; single `.pre-migration` file overwritten/deleted; no guard against a **newer** DB opened by an older build. | `db.js:391-438` | keep dated backups, refuse to open newer schema, one-way version bump | S |
| C-03 | Schema | Money is `REAL`; no `CHECK` (amount > 0, status enum), `quantity INTEGER` while UI stores decimals (works via SQLite flexible typing); `payment_due_days`/`reminder_days` unchecked. | `db.js` | integer-paise columns (WP3) + CHECKs via table-rebuild migration | L |
| C-04 | Perf | Unbounded reads: `cusOrders/supOrders/quickSales/notifications:getAll`, `invoices:getByCustomer`, `transactions:getByCustomer`, `getCustomers()/getProducts()` on every editor open; missing indexes: `customer_order_items(order_id)`, `supplier_order_items(order_id)`, `invoice_items(product_code)`, `invoices(status)`, `notifications(invoice_no, created_at)`, `customer_jama(jama_remark)` (scanner `GROUP BY`). Fine at 56 invoices; plan for 10k+ invoices / 20k ledger rows (no virtualisation). | `ipcHandlers.js` (see §3) | paginate ledgers, add indexes, run `EXPLAIN QUERY PLAN` on a 50k-row copy | M |
| E-09 | React | `AddAccountEntry`/`AddSupplierAccountEntry` call hooks **after** an early `return` and call `navigate(-1)` during render (ESLint `rules-of-hooks` ×29). | `AddAccountEntry.jsx:14-37` | move guard below hooks / use `<Navigate>` | S |
| E-10 | React | `window.history.replaceState` used in 7 places instead of `navigate(...,{replace:true,state:{}})` (documented convention); router `location.state` stays set so effects re-fire when `sortedBuyers`/`products` change (page jumps while typing in search). | `BuyerAccount.jsx:121`, `SupplierAccount.jsx`, `CustomerOrder.jsx:120`, `SupplierOrder.jsx`, `PriceList.jsx:111`, `Invoice.jsx:589`, `CreateQuickSales.jsx:452` | follow the convention | S |
| E-11 | Routing | Customer list **Ctrl+N** navigates to `/accounts/buyers/add` (route does not exist → 404). | `BuyerAccount.jsx:75` | `/accounts/customers/add` | S |
| E-12 | Forms | Delete flows don't set `savedRef.current = true` before `navigate` (convention); `isDirty` for create mode in `Add*Account` only checks `name`. | `AddBuyerAccount.jsx:73-75,118-131`, `AddSupplierAccount.jsx`, `AddAccountEntry.jsx:172-197`, `AddSupplierAccountEntry.jsx` | per CLAUDE.md | S |
| E-13 | Robustness | `setInvoices(invData || [])` stores an `{error}` object when the handler fails → `invoices.map` throws → route error page. Same pattern for transactions and list pages (`res.data || res`). | `BuyerAccountDetail.jsx:179-195` | use E-01 wrapper | S |
| E-14 | UX/safety | "Delete payment" (invoice) deletes immediately, no confirmation, no in-flight guard. | `Invoice.jsx:1337-1342,2066-2073` | confirm modal | S |
| E-15 | Copy | Reminder UI says "Remind after N days **if balance is zero or negative**" and "Balance Clear — reminder was set" but the scanner reminds when payment is **pending**. | `BuyerAccountDetail.jsx:362-365,908,920-935`; `main.cjs:122-126` | rewrite copy / logic | S |
| E-16 | PriceList | After delete the page refetches **all** products (`getProducts()`), replacing the paged slice; F5 does `window.location.reload()`. | `PriceList.jsx:157-183,79` | refetch with current params | S |
| E-17 | Tooling | `npm run lint` fails: 358 errors / 27 warnings. 327 are false `no-unused-vars` (JSX usage not recognised — config lacks `eslint-plugin-react`/`jsx-uses-vars`); real: 29 rules-of-hooks, 24 exhaustive-deps, 2 `no-empty`. | `eslint.config.mjs` | add react plugin, fix real ones, gate CI | S |
| E-18 | Perf | `AccountRow` is `React.memo` but receives `editDraft` and non-stable formatters each render (memo never hits); inline-edit path is dead code (`setEditingRow` is only ever called with `null`) in both detail pages (~120 lines each). | `BuyerAccountDetail.jsx:23-129` | delete dead code | S |
| E-19 | Lists | `ListQuickSales`, `CustomerOrder`, `SupplierOrder`, `NotificationsPage` fetch whole tables and paginate client-side (OK now; no virtualisation later). | `ipcHandlers.js:544,1105,1353,1668` | server paging when > ~5k rows | M |
| E-20 | Print | Order PDFs/QS PDFs/Invoice PDFs each re-implement `fmtDate`, `fmtNum`, Devanagari registration; font (~250 KB base64) is imported eagerly (main chunk 567 KB). | `generate*PDF.js` | shared `pdfKit.js`, lazy-load PDF + font | M |
| F-01 | Duplication | ≈ 3.5–4 k of 16.5 k frontend lines are copies (see §3 duplication table). | — | WP7 | L |
| F-02 | Handlers | `ipcHandlers.js` is one 1,782-line closure; customer/supplier maal/jama/order blocks are ~35 % mirrored. | `ipcHandlers.js` | split by domain, shared factory | L |
| F-03 | Packaging | `asarUnpack: "backend/**/*.db"` points at a folder that no longer exists; installer never verified; no code signing; no update path; `license` ISC vs MIT; `BrowserWindow` icon path relative (`icons/icon.ico`). | `package.json`, `main.cjs:472` | fix, build & test upgrade-in-place | M |
| F-04 | Tests | No automated tests; better-sqlite3 is compiled for Electron's ABI so plain Node tests need `electron-rebuild`/run under `ELECTRON_RUN_AS_NODE`. | — | WP8 | M |
| G-01 | Tokens | **283** uses of generic Tailwind palette classes (`bg-red-700` ×25, `text-red-600` ×23, `bg-red-50`, `text-emerald-700`, `bg-amber-50` …) despite design.md "Never use a Tailwind generic colour"; **32** distinct hex values incl. off-palette `#1E40AF #003EA8 #1D4ED8 #FFF3CD #FFC107 #F59E0B #EF4444 #4ADE80 #DBE1FF #F1F5F9 #FAFBFF #F0F7FF`; two reds (`#BA1A1A` text, `#DC2626` action) used interchangeably; CSS variables defined but unused (design.md admits it). | `src/**/*.jsx`, `index.css:5-40` | `@theme` tokens + semantic classes; codemod hex → token | M |
| G-02 | Content | Number/date formatting inconsistent: ≥ 5 money formatters (`formatNumber` int/2dp, `formatIndian`, `toFixed(2)`, `Intl` currency, PDF `fmtNum`), dates shown as `DD-MM-YYYY` (ledgers), `12 Jan 2025` (lists), raw `YYYY-MM-DD` (invoice payment table), `DD/MM/YYYY` (PDF). | `Invoice.jsx:543-559,2036`, `BuyerAccountDetail.jsx:452-463` | shared `formatMoney/formatDate` | S |
| G-03 | Modals | 18 files contain a glass overlay but only 5 use `DeleteConfirmModal`; ≥ 11 hand-rolled confirm/delete modals (Invoice ×4, detail pages ×3 each, AddAccountEntry ×1, orders, QS) with different Esc/backdrop/in-flight behaviour; none except `ShortcutsModal` trap focus; shared `DeleteConfirmModal` lets Esc/backdrop cancel **while deleting**; `NavigationWarningModal` has no Esc/autofocus and its destructive button is first. | `components/*Modal.jsx`, pages | one `<ConfirmDialog>` with focus trap/Esc/loading | M |
| G-04 | A11y | Contrast failures (computed): placeholder `#C3C6D7` **1.54–1.70:1**, SelectDropdown placeholder `#434655/50` **2.45:1**, nav icons/helper text `#94A3B8` **2.56:1**, amber `#F59E0B` **2.15:1**, success `#16A34A` **3.30:1**; 9–10 px labels everywhere. | `SelectDropdown.jsx:156`, `NavBar.jsx:181`, forms | raise tokens to ≥ 4.5:1 | S |
| G-05 | A11y | 105 `<label>` but only 5 `htmlFor`; 24 `aria-label`s vs ≥ 100 icon-only buttons; toggle switch without `role="switch"`; SelectDropdown doesn't close/handle `Tab`, no `aria-activedescendant`; table action buttons have `title` only; 0 uses of `prefers-reduced-motion`. | many | wrap inputs in a `<FormField>` that wires id/label/error | M |
| G-06 | Shortcuts | Ctrl+S is documented as "Save current form" but works only on Invoice/Orders/QS; Ctrl+P is **swallowed globally** but handled only on 4 editor pages (Price List and ledgers have Print buttons but no shortcut); Ctrl+F swallowed on pages without search; shortcut cheat sheet says "Estimate" while the same page/PDF/notifications say "Invoice". | `useGlobalShortcuts.js:52-80` | only `preventDefault` when a page registered a handler | S |
| G-07 | Shared UI | Copy-pasted: `AddItemForm` ×4 (Invoice, QS, 2 orders), pagination footer ×7, printer modal inline ×2 (detail pages) + native `<select>` (3 places; design.md: "never native select"), PDF download/print blocks ×7, three different Not-Found screens, status chips ×4 with different colour mapping between list and editor pages. | see §3 | WP7a/b | L |

---

### P3 — Low

| ID | Finding | File:line |
|---|---|---|
| A-24 | Invoice time re-stamped on **every** save, including Ctrl+S with no changes. | `Invoice.jsx:1149-1152` |
| A-25 | `ensureProduct` creates junk products (`name = code`, NULL price); test DB: 3 NULL-price products incl. blank code `''`. | `ipcHandlers.js:576,662`, `products:delete` blank branch |
| A-26 | Rate input spec differs by page (`min=1 step=1` Invoice/QS vs `min=0 step=0.01` orders); product edit blocks `selling ≤ cost` (no zero-margin/loss items). | `Invoice.jsx:296`, `AddCustomerOrder.jsx:148`, `AddPriceListProduct.jsx:94` |
| A-27 | `formatName()` replaces hyphens in product names on load ("T-Shirt" → "T Shirt"), so invoice view/PDF can differ from the catalog. | `Invoice.jsx:637-644` |
| A-28 | `invoices:getNextId` preview ignores concurrent creates; `document_sequences` has no recycling although CLAUDE.md says it does (code always increments). | `ipcHandlers.js:453-456` |
| A-29 | Notification text rounding differs (`toLocaleString` vs `Math.round`) between `recalculateInvoiceStatus`, bulk refresh and `main.cjs`. | `ipcHandlers.js:92,1032`, `main.cjs:139` |
| B-07 | No Windows `AppUserModelId` (toast title shows generic id); no `before-quit` DB close; `second-instance` handler registered twice; no `minWidth/minHeight`. | `main.cjs:38,463,471` |
| B-08 | `print:pdf` unlinks the temp file after 30 s even if the spooler still reads it (large PDFs). | `main.cjs:447-451` |
| C-05 | `quick_sales` cleanup uses UTC `date('now')`, other jobs use `'localtime'`. | `main.cjs:68-75` |
| C-06 | `translate:checkMissing/getMarathiNames` build `IN (?,?,…)` from caller arrays (SQLite variable limit 32,766). | `ipcHandlers.js:1749-1768` |
| D-01 | Marathi batch runs every launch/hour until all products done, sequential network, `toast.loading` for the whole run. | `main.cjs:321-407,589-600` |
| E-21 | `isSubmitting={isAddingItemRef.current}` / `disabled={isPaymentSubmittingRef.current}` read refs during render (labels never update). | `Invoice.jsx:1863,2141` |
| E-22 | Dead code: print CSS (`@media print` block + 53 `print:` utility uses; `window.print()` never called), `NavBar.jsx` exported `Layout`, "GST Number" field that has no column, `customPackingType` branch, `VoiceInput` listed in design.md. | `index.css:~60-95`, `NavBar.jsx:61-70`, `BuyerAccountDetail.jsx:865-870` |
| E-23 | `setTimeout(() => navigate(...), 500)` after delete without cleanup. | `Invoice.jsx:1274`, orders, QS |
| E-24 | Weight calculator allows negative subtotals; no `aria` on popup. | `WeightCalculator.jsx` |
| E-25 | Delete-account modal says "All pending drafts for this customer…" (no drafts exist). | `AddBuyerAccount.jsx:258` |
| G-08 | Layout archetype drift: list pages use `h-screen overflow-hidden` + inner scroll, detail/editor pages use document scroll; `Customer's Accounts` title grammar; no minimum window size (fixed 240 px nav). | list pages, `main.cjs` |
| G-09 | 27 of 73 success toasts omit "successfully" (design.md §16); status-chip copy differs (`Awaiting` vs `Awaiting Payment`). | many |
| G-10 | No unsaved-changes guard on `AddPriceListProduct` (all other forms have one). | `AddPriceListProduct.jsx` |
| G-11 | Terminology: Estimate vs Invoice, Maal/Jama vs Debit/Credit, Customer vs Buyer (code), Price vs Rate by page. | app-wide |

### Info

- I-01 Owner's test DB is tracked in git (`docs/erp.db`) — per owner decision not a finding; keep real data out of the repo.
- I-02 Phase-2 features (voice, bill scanner) have no stray code in `src`; `design.md` §14 still lists `VoiceInput.jsx`.
- I-03 CLAUDE.md drift: ID recycling and `erp.db.backup-{date}` are not implemented (code uses `.pre-migration`), `docs/To-Do.md` missing, handler count is 78 (doc: ~50).

---

## 3. Cross-cutting matrices

### 3.1 IPC channel ↔ handler ↔ renderer ↔ validation

`ipcMain.handle` registrations: **78** (76 in `ipcHandlers.js`, 2 in `main.cjs`). `ALLOWED_CHANNELS`: **78**. Set difference both ways: **0**. Every handler is referenced by the renderer (directly or via a `window.api.*` shorthand); the only "unknown" token found, `notifications:localUpdate`, is a DOM `CustomEvent`, not IPC.

| Domain | Channels | Server validation | Linked-entry guard (server) | Renderer checks `.error` |
|---|---|---|---|---|
| products (5) | getAll/get/create/update/delete | required code+name only; none for numbers | n/a | create/update/delete **no** (E-01) |
| customers (15) | CRUD + deps + bulk + maal + txn | none (A-08) | delete only (`maalDelete`, `txnDelete`) | mixed — 6 sites ignore |
| suppliers (+maal, +txn) (15) | CRUD + bulk + maal + txn | none | **none** (A-04) | mixed — 4 sites ignore |
| invoices (12) | CRUD, payments, unpaid, refresh | required fields, `addPayment` amount>0 + ownership ✔ | n/a | Invoice page partly |
| orders (12) | cus/sup CRUD | required fields only | payment moves with customer ✔ | ✔ |
| quick sales (6) | CRUD | required fields only | n/a | ✔ |
| notifications (6) | read/delete | id only | n/a | **no** (5 sites) |
| translate (4) | transliteration | array/string only | n/a | partial |
| print (2) | `print:pdf` | `pdfBase64` present only | n/a | ✔ |
| auth (1) | out of scope | — | — | — |

Shorthand methods in `preload.js` bypass the allow-list only for fixed channels (safe). `wrap()` returns `err.message` verbatim (SQL/FK text reaches toasts).

### 3.2 Money-flow map (where a total is computed)

| Place | How | Rounding |
|---|---|---|
| `Invoice.jsx` line `amount` | `qty*price` → `toFixed(3)` string | 3 dp |
| `Invoice.jsx calculateGrandTotal` | Σ amounts + charges | **`Math.round`** |
| `invoices:create/update` | Σ raw `qty*price` + charges | **none** |
| `customer_maal_account.maal_amount` | copy of backend total | none |
| `generateInvoicePDF` | UI total (rounded) but `Pending` = backend `balance_due` | mixed |
| `recalculateInvoiceStatus` | `SUM(jama)` vs `grand_total` | float `>=` |
| `main.cjs runOverdueRefresh` | `(grand_total - paid) > 0` | float |
| Quick sale (UI, backend, PDF) | Σ → `Math.round` | **consistent ✔** |
| Orders | no totals | — |
| Ledger pages | Σ of filtered rows | float, `Math.round` for card |

### 3.3 Query inventory (growth-relevant)

| Query | Bounded? | Index | Note |
|---|---|---|---|
| `products:getAll` (paged / legacy all) | LIMIT when `limit` truthy | none on `name` (LIKE `%x%`) | editors load **all** each open |
| `customers/suppliers:getAll` | same | — | E-04 |
| `invoices:getByCustomer`, `transactions:getByCustomer`, `suppliersMaal:getBySupplier`, `supplierTransactions:getBySupplier` | **no** | per-customer indexes ✔ | all rows rendered |
| `cusOrders/supOrders:getAll` | **no**, `LEFT JOIN … GROUP BY` | item `order_id` **missing** | automatic index per call |
| `quickSales:getAll`, `notifications:getAll` | **no** | `notifications.created_at` missing | QS auto-pruned at 30 d |
| notification scanner joins | n/a | `jama_remark` unindexed | `GROUP BY` per run |
| N+1 loops | none found in handlers (bulk refresh is set-based ✔); `translate:toMarathi` loops per code (network) | — | — |

### 3.4 `.error` handling at call sites
132 `window.api` call sites; **26 discard the result entirely** (list in E-01); the rest check `.error`/`.success` correctly (account entry forms, orders, quick sales, invoice save/payment).

### 3.5 Effect & listener inventory
Cleaned up correctly (verified): `Layout` (4 IPC listeners), `NavBar` (IPC + `CustomEvent`), `useGlobalShortcuts`, all dropdown click-outside handlers, `WeightCalculator`, page shortcut listeners, `beforeunload` guards. Not cleaned: `setTimeout(navigate)` after deletes (E-23). Risky effects: `Invoice.jsx:630-722` (E-02), `*List` return-scroll effects (E-10), `Invoice.jsx:772-782` attaches native `change` listeners to every `input/select/textarea` in the document (smell). No intervals in the renderer. Main process: one hourly `setInterval` with re-entrancy guard on transliteration ✔.

### 3.6 Duplication (estimated)

| Pair | Lines | Differing after name-normalisation | ≈ duplicated |
|---|---|---|---|
| `BuyerAccountDetail` ↔ `SupplierAccountDetail` | 1,214 / 1,241 | 305 of 2,455 | **88 %** |
| `AddCustomerOrder` ↔ `AddSupplierOrder` | 859 / 856 | 101 of 859 | **88 %** |
| `CustomerOrder` ↔ `SupplierOrder` | 518 / 517 | 21 | **96 %** |
| `BuyerAccount` ↔ `SupplierAccount` | 487 / 475 | 91 | **81 %** |
| `AddBuyerAccount` ↔ `AddSupplierAccount` | 266 / 264 | 32 | **88 %** |
| `AddItemForm` in Invoice / QS / 2 orders | ~330 each | — | ~70 % |
| Pagination footer (7 list pages) | ~75 each | 0 | 100 % |
| Print/PDF/printer-modal flow (7 pages) | ~90 each | 0 | 100 % |
| Customer vs supplier handlers in `ipcHandlers.js` | ~600 of 1,782 | — | ~35 % |
| `generate*PDF.js` helpers | 4 files | — | ~50 % |

Extraction targets by risk-reduction: (1) `<LedgerAccountDetail kind="customer|supplier">` + shared `ledgerService`; (2) `useListPage()` (server/client paging, sort, search, return-to-row) + `<DataTable>`/`<Pagination>`; (3) `<DocumentEditor>` parts (`AddItemForm`, totals, save guard, print flow); (4) `pdfKit.js`; (5) `ledger` handler factory for customer/supplier.

### 3.7 Dependency & tooling results (verbatim summaries in Appendix)
`npm audit`: 34 vulns (1 critical, 28 high, 3 moderate, 2 low) — direct: `electron`, `electron-builder`, `react-router-dom`, `vite`. `npm outdated`: Electron 37→45, electron-builder 24→26, better-sqlite3 12.2→12.11 (13.0 available), React 19.1→19.3, react-router-dom 7.8→7.18, Vite 6.4.1→6.4.5 (8.x available), Tailwind 4.1.11→4.3.3. `eslint`: 385 problems (see E-17).

### 3.8 UI/UX conformance matrix (Phase G)

Legend: ✔ conforms · ✖ deviates · — not applicable. Criteria: **Tok** tokens only (no generic Tailwind) · **Mod** uses shared modal · **Sel** no native select · **Guard** unsaved-changes guard · **Save** Ctrl+S works · **A11y** labels wired to inputs · **Err** checks `{error}` on mutations · **Page** pagination pattern.

| Page | Tok | Mod | Sel | Guard | Save | A11y | Err | Page |
|---|---|---|---|---|---|---|---|---|
| Invoice | ✖ emerald/amber/red | ✖ 4 inline | ✔ | ✔ | ✔ | ✖ | ✖ partial | — |
| Quick Sale create | ✖ | ✖ inline | ✔ | ✔ | ✔ | ✖ | ✔ | — |
| Quick Sales list | ✖ | ✖ inline | ✔ | — | — | ✖ | ✔ | client |
| Price List | ✖ | ✖ inline + shared printer | ✔ | — | — | ✖ | ✖ | server (+bug) |
| Add/Edit Product | ✖ | ✔ shared | ✔ | ✖ none | ✖ | ✖ | ✖ | — |
| Customer / Supplier list | ✖ | ✔ delete shared | ✔ | — | — | ✖ | ✔ | **hybrid (E-04)** |
| Customer / Supplier detail | ✖ | ✖ 3 inline + inline printer w/ native select | ✖ | — | — | ✖ | ✖ reminders | client (no paging) |
| Add/Edit Customer / Supplier | ✖ | ✔ shared | ✔ | ✔ (create-mode rule ✖) | ✖ | ✖ | ✖ | — |
| Add/Edit Ledger entry | ✖ | ✖ inline delete | ✔ | ✔ | ✖ | ✖ | ✔ | — |
| Customer / Supplier orders list | ✖ | ✖ inline | ✔ | — | — | ✖ | ✔ | client |
| Add/Edit order | ✖ | ✖ inline | ✔ | ✔ | ✔ | ✖ | ✔ | — |
| Notifications | ✖ | — (Delete All has **no confirm**) | — | — | — | ✖ | ✖ | none |
| Login (UI only) | ✖ | — | — | — | — | ✔ (`htmlFor`) | — | — |
| 404 / RecordNotFound / AccountNotFound / ErrorBoundary | ✖ | — | — | — | — | ✖ | — | 3 designs |

### 3.9 Colour inventory (top of 32 distinct hex values)
`#434655`×453 · `#004AC6`×349 · `#191C1E`×173 · `#C3C6D7`×170 · `#F2F4F6`×159 · `#2563EB`×91 · `#DC2626`×77 · `#BA1A1A`×70 · `#64748B`×54 · `#E6E8EA`×47 · `#0F172A`×44 · `#ECEEF0`×42 · `#E2E8F0`×37 · `#F7F9FB`×35 · `#E0E3E5`×29. Off-palette: `#EFF6FF #94A3B8 #F1F5F9 #1D4ED8 #F8FAFC #DBE1FF #FFF3CD #FFC107 #1E40AF #003EA8 #F59E0B #FAFBFF #F0F7FF #EF4444 #B91C1C #4ADE80`. Radii: `rounded-lg`×206, `-xl`×143, `-full`×111, `-2xl`×22, `-md`×12 (design.md asks for `rounded-xl` on cards/buttons).

### 3.10 Computed contrast (WCAG AA = 4.5:1 text, 3:1 UI)
Pass: `#434655/#fff` 9.35 · `#64748B/#fff` 4.76 · white on `#2563EB` 5.17 · white on `#004AC6` 7.51 · white on `#DC2626` 4.83 · `#BA1A1A/#fff` 6.46 · status chips 4.5–5.5.
**Fail:** `#64748B` on `#F2F4F6` 4.32 · `#94A3B8/#fff` 2.56 · `#C3C6D7` placeholder 1.54–1.70 · SelectDropdown placeholder 2.45 · `#16A34A/#fff` 3.30 · `#F59E0B/#fff` 2.15.

### 3.11 Recommended shared component library
`<PageHeader>`, `<ListPage>` (+`useListPage`), `<DataTable>` + `<Pagination>`, `<FormField>` (label/id/error/required), `<MoneyInput>`, `<DateInput>`, `<ConfirmDialog>` (focus trap, Esc, loading), `<PrintDialog>` (printer select via `SelectDropdown`), `<StatusBadge>`, `<EmptyState>`, `<NotFound kind>`, `<AmountText>`; plus hooks `useSubmitGuard`, `useApi` (throws on `.error`), `usePdfActions`. Replaces: 11 inline modals, 7 pagination footers, 7 print flows, 3 not-found pages, 4 `AddItemForm`s.

---

## 4. Verified good (do not re-litigate)

- IPC surface: `contextIsolation:true`, `nodeIntegration:false`, generic `invoke` gated by an allow-list that matches the 78 handlers exactly; no unused handlers.
- SQL: parameter binding everywhere; the only interpolations are allow-listed `ORDER BY` columns and `?`-placeholder lists; `safeAddColumn` takes constants.
- Transactions wrap every multi-table create/update/delete (invoices, orders, quick sales, QS cleanup, notification batches); `foreign_keys=ON`; schema validated on every start with a native error dialog.
- Quick-sale totals are rounded consistently in UI, backend and PDF.
- Server-side guards that exist are correct: `customers:maalDelete`, `customers:txnDelete`, `invoices:addPayment` (invoice ownership), `customers:maalUpdate` (customer scoping of the invoice update).
- Idempotent daily jobs via `app_state` markers and `reminder_key UNIQUE` + `INSERT OR IGNORE`; overdue refresh is set-based (no N+1).
- Listener/timer cleanup in `Layout`, `NavBar`, dropdowns, shortcuts hook, `WeightCalculator`; ref-based guards on *Add Item* and *Add Payment*; delete modals disable while pending (except shared `DeleteConfirmModal` backdrop).
- `getLocalDateString()` avoids the UTC-date bug; production build strips `console.log/warn`; `verbose` SQL logging is dev-only.
- Test-DB integrity: `PRAGMA integrity_check = ok`; 0 orphan linked jama; 0 maal≠invoice totals; 0 text-typed amounts; 0 duplicate customer names/products.
- No dangerous HTML sinks: `dangerouslySetInnerHTML`, `eval`, `shell.openExternal`, `executeJavaScript` — none found.

---

## 5. Remediation roadmap (fix one work package at a time, in this order)

| WP | Scope | Findings | Files | Risk | Proof | Depends on |
|---|---|---|---|---|---|---|
| **WP0** | Safety net first: backup/integrity (C-01), `useSubmitGuard` on all saves (A-02) | C-01, A-02, C-02 | `db.js`, `main.cjs`, `Invoice.jsx`, orders, QS | low | hold Ctrl+S → 1 doc; backup file created daily | — |
| **WP1** | Money & status correctness | A-01, A-03, A-19, A-20, A-29, C-03 (paise) | new `shared/money.js`, `ipcHandlers.js`, `main.cjs`, PDFs, migration | high (data migration, backup first) | unit tests + audit queries return 0 mismatches | WP0 |
| **WP2** | Validation + guard layer, `{error}` handling | A-04, A-05, A-06, A-07, A-08, A-09, A-11, A-15, E-01, E-13 | `ipcHandlers.js` (split by domain), `useApi` | med | fuzz table; direct-IPC tests | WP1 |
| **WP3** | Invoice editor state & price-sync | E-02, E-03, A-12, E-14, E-21 | `Invoice.jsx` | med | manual flow + test | WP2 |
| **WP4** | Lists/pagination/PDF truncation/ledger totals | E-04, E-05, E-06, E-16, E-10, E-11, A-21, C-04 | list pages, `PriceList`, ledger pages | med | >25 customers fixture | WP2 |
| **WP5** | Forms & quantity precision | E-07, A-10, E-09, E-12, A-26 | account/order/product forms | low | browser form tests | WP2 |
| **WP6** | Main-process hygiene & security hardening | B-02…B-06, A-22, A-23, E-08, D-01, B-01 (Electron/electron-builder upgrade) | `main.cjs`, `package.json` | med | `npm audit`, packaged install test | — |
| **WP7a** | Design tokens + local font | G-01, G-02, G-04, B-06 | `index.css`, codemod | low | visual diff | — |
| **WP7b** | Shared UI primitives | G-03, G-05, G-06, G-07, E-18, E-22 | `src/components/*` | med | page-by-page swap | WP7a |
| **WP7c** | Page-by-page UX conformance pass using §3.8 | G-08…G-11, A-14, A-16 | all pages | low | matrix all ✔ | WP7b |
| **WP7** | De-duplication (ledger detail, orders, lists, PDF kit, handler factory) | F-01, F-02, E-20 | broad | med | tests green | WP7b |
| **WP8** | Tests + CI | F-04, E-17 | Vitest, lint config, CI | low | CI green | after WP1 |
| **WP9** | Packaging & release | F-03 | `package.json`, installer, signing, update strategy, runbook | med | install → upgrade over populated DB | WP6 |

**Recommended first work package: WP0 (backup + submit guard), then WP1.**

---

## Appendix

**A. `npm audit` (summary):** 34 vulnerabilities — 2 low, 3 moderate, 28 high, 1 critical (`tar` via `electron-builder`). Direct packages with fixes: `electron` (→45, major), `electron-builder` (→26, major), `react-router-dom` (`npm audit fix`), `vite` (`npm audit fix`). Run `npm audit` for the full advisory list (not reproduced to avoid stale data).
**B. `npx eslint .`:** `✖ 385 problems (358 errors, 27 warnings)` — 327 `no-unused-vars` (false positives: no React/JSX-usage rule), 29 `react-hooks/rules-of-hooks` (AddAccountEntry ×~17, AddSupplierAccountEntry ×~12), 24 `react-hooks/exhaustive-deps`, 2 `no-empty` (`Invoice.jsx:314`, `CreateQuickSales.jsx:286`), plus `react-refresh/only-export-components` warnings. Full output was saved to the session scratchpad.
**C. Test-DB audit queries** (run on a copy): status-vs-payments mismatch (10 rows listed in A-03), fractional totals (10 rows in A-01), invoices without maal (27), linked payments with non-`Invoice ` remarks (2), `marathi_name = name` (1 product), NULL-price products (3), payment-type histogram (`Cash 40, Bank Transfer 8, Cheque 7, UPI 6`), `journal_mode=delete`, `integrity_check=ok`.
**D. Not verified (need a running app):** E-02 reload race, E-07 native step validation, A-02 repeat-key behaviour, installer/upgrade behaviour (F-03), `EXPLAIN QUERY PLAN` on a 50k-row copy (C-04).

> **Audit complete. No source files were changed.** Found 2 P0, 18 P1, 44 P2, 20 P3. Recommended first work package: **WP0 → WP1**.
