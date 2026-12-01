# AGS ERP Desktop 2.7.0 — Release notes

**Release date:** November 2026 · **Previous version:** 2.6.2 · **Platform:** Windows (installer), data stays 100 % local in one SQLite file.

2.7.0 is a **money-correctness and data-safety release**. Every amount that is shown, printed and stored now follows one rule, an invoice's status always comes from its payments, a ledger entry can no longer be mixed up with another customer's entry, and the screens and PDFs were brought to one look (fonts, dates, paper sizes, accessibility). It also contains **data migrations** — read *Upgrading* before you install.

---

## ⚠️ Upgrading — read this first

**Back up first.** Close the app and copy `erp.db` (folder: `%APPDATA%\ags-erp\`, see `docs/USER_GUIDE.md`) to a safe place. 2.7.0 also makes its own copy before each data step (`erp.db.backup-vN-<time>`, next to `erp.db`).

**What happens at the first start of 2.7.0** (automatic, once, about a second for a shop-sized database):

| Step | What it does | What it never touches |
|---|---|---|
| v2 / v3 | Re-computes every **invoice total** with the one agreed rule (line amounts to 3 decimals, rounded **once** to a whole rupee) and copies it to that invoice's own ledger row | invoice lines, rates, charges, payments, other customers' ledger rows |
| v4 | Whole rupees for **amounts owed / paid** (invoice totals, ledger amounts, payments, quick-sale totals). **At most ₹0.50 per value** | rates, line items, packing / freight / riksha, products, supplier tables |
| v5 | Raises invoice **statuses** to what the linked payments say (never lowers one), fixes notification amounts and document counters, drops four empty legacy tables | money |
| v6 | Marks the unpaid invoices of the accounts the owner approved as settled **as paid** (status only) | everything except that status |

Every step runs in **its own transaction**, checks its own result and **rolls back on any difference**. If anything goes wrong the app shows a dialog with the path of the backup instead of starting on half-changed data; the next start resumes at the failed step.

*Proven on a copy of the real shop database (397 invoices, schema v1 → v6):* 237 invoice totals and 49 payments changed, none by more than ₹0.50; 121 statuses changed, 0 downgrades; no row of any data table added or lost; customers, suppliers, products, invoice lines, quick sales, supplier ledger, orders and counters identical.

*Packaged-app rehearsal (the unpacked Windows build, started once on a copy of that 29 November database):* migrated v1 → v6 without a dialog, integrity check OK, readiness report **0 FAIL** (237 totals and 49 payments rounded, none by more than ₹0.50; the two ATTENTION lines are the known old-data patterns). On an older 7 November copy the app's daily job also deleted quick sales older than 30 days at that first start — existing behaviour, see `docs/migrations.md`.

**To verify it yourself** (≈ 15 minutes, always on copies) follow *Verifying an upgrade yourself* in `docs/migrations.md` — `npm run report:prod-readiness` must print **0 FAIL**.

**Rolling back:** close the app, copy your backup over `erp.db`, reinstall 2.6.x. Restoring the backup is the only way back to the old numbers — statuses and rounded amounts stay as migrated otherwise.

**There is no auto-update.** Install the new installer over the old one; your data is not in the program folder.

---

## What's new

### Money you can trust
* **One total rule everywhere** — Invoice, Quick Sale, ledger, PDF and notifications agree to the rupee. The backend decides the total (the screen only shows it), so a bill can no longer differ from its ledger entry.
* **Decimal rates** — a rate can have up to **2 decimals** (4.50, 12.25) and is entered, shown, saved and printed exactly. Old documents keep their exact rates.
* **Quantities keep 3 decimals** exactly (0.125 kg stays 0.125 — it used to become 0.13 in orders).
* **Whole-rupee amounts** for payments, advances, ledger entries, charges, with plain inline messages ("Whole rupees only", "Cannot be negative").
* **Never-negative charges**, line amounts shown to 3 decimals so a hand-check gives the same total.

### Invoices and payments
* **Status always comes from the payments** — one function (`computeInvoiceStatus`) is used by the app, the overdue refresh and the migrations. A fully paid invoice can no longer show as overdue.
* **Payments follow the invoice**: moving an invoice to another customer moves its payments too.
* **Redesigned payment, summary and output sections** (Invoice + Quick Sale share one look); payment history with status, paid / balance strip.
* Customer reminders are **no longer switched off** when you edit a customer's name or mobile.
* **Double-click / held Ctrl+S creates one document, not two** (Invoice, Quick Sale, Customer and Supplier Order).

### Ledgers
* **A ledger entry is found by its row id** (or invoice number *and* customer), never by number alone — an entry of one customer can no longer overwrite another customer's. Two **database triggers** (re-created at every start) refuse a manual ledger number that belongs to another customer's invoice.
* Entries created by an invoice or an order stay **protected** (edit or delete them on the invoice / order); deleting an invoice from a ledger removes its payments and its overdue notice too and re-checks other invoices' statuses.
* Customer and supplier lists now show **every** customer / supplier (rows beyond the first 25 used to be reachable only by search).
* Ledger date filter includes the **From** day; Ctrl+N on the customer list opens the right page.

### Printing and PDFs
* **A5 (default) and A4** for every document — chosen in the print dialog; the dialog shows the default printer's name and opens instantly.
* One **Save as PDF / Print** behaviour with clear "PDF saved" messages (file name, folder, *Show in folder*) on Invoice, Quick Sale, Orders, ledgers and Price List.
* **Price List PDF prints the whole list** (same search and sort as the screen).
* Ledger PDFs: both tables start at the same height; a negative balance keeps its minus sign and says "advance received / paid"; order PDFs show the advance payment.
* Invoice and Quick Sale totals and notes **start a new page** instead of running off the bottom of a long document.

### Look and feel
* **Hover sidebar** (icon rail that opens over the page, pin option).
* **One date format** (dd/mm/yyyy) with an app-owned date box; one font weight scale; bundled **Inter font** (no internet needed).
* **Accessibility** pass: labels, names, dialogs with focus management, permanent guards in the test suite.
* No more "Generating Marathi script…" popup when offline.

### Tools for the owner / developer
* `npm run report:prod-readiness` — read-only report that judges a database migration (0 FAIL required).
* `npm run settle:invoices` — one-off tool to mark approved settled accounts' invoices as paid (dry run by default).
* **Automated tests are now part of the repository:** about 140 unit tests (`npm test`) and integration suites that run inside Electron (`npm run test:integration:*`, see `docs/testing.md`).
* `npm run lint` is meaningful again (0 errors); `npm run lint:a11y` guards accessibility.

---

## Fixed in the final release review

A full review of the whole change (backend, invoice / quick-sale / PDF, accounts / orders / shared screens, security) found and fixed:

* A payment could be linked to **another customer's invoice** through the ledger → refused.
* Editing a customer payment could re-attach it to another customer's invoice or alter an invoice-linked / order-linked payment → refused; edits are scoped to the customer.
* **Delete in a ledger** left an invoice's payments orphaned and could leave an invoice marked paid → payments and the overdue notice are removed with the invoice, statuses are recalculated.
* Saving a product with no cost price **erased** the stored cost price → kept.
* A manual ledger number such as `E-<next>` that a future invoice would receive is now **reserved** (no later collision).
* The v4 data migration could touch another account's notification that carried the same invoice number → scoped by account.
* `print:pdf` accepted a renderer-supplied file name with path parts → only a plain file name is used.
* Customer / supplier **delete** said "deleted" when the database refused (the customer has invoices); the unsaved-changes guard blocked the page after a confirmed delete; create forms ignored an address / mobile typed before leaving.
* The daily overdue job marked **partly paid** invoices as overdue while the app's own rule says only an unpaid invoice can be overdue (the status flipped back and forth) → the job now follows the one rule; an unused bulk "refresh overdue" handler with different rules was removed.
* An **overdue notice** kept the old customer and amount after its invoice moved to another customer or changed its total → it follows the invoice.
* **Delete Filtered** on the customer / supplier ledger was offered with no filter set (it then meant "delete the whole ledger") → it appears only while a date or search filter is active.
* A failed IPC call while saving an invoice payment was not reported → an error message is shown.
* **Editing a saved invoice** and adding a line (for example with a new product) reloaded the invoice and could replace the lines and header you were editing → the invoice is loaded once.
* The customer reminder default (0 days) switched a reminder on that could never fire.
* Two entry forms called React hooks after an early return (could crash on an unknown route).
* Lint: 436 → 0 errors (JSX-aware config, dead code removed).

---

## Carried over from 2.6.x (known, not regressions)

These findings of the production-readiness audit are **still open** (E-03 — a line sold at another rate updates the Price List — and E-06 — the ledger balance follows the active filter — are kept on purpose, as decided by the owner); each is listed with its audit ID in `docs/code_review_findings.md` §0 and in `docs/To-Do.md`:

* **E-08** — saving a new product waits for the internet transliteration when offline (up to a few seconds per word).
* **A-14 / E-14** — deleting an order from the *list* keeps its advance payment without asking; deleting an invoice payment has no confirmation.
* **A-09** — the reminder scan (see below).

## Known limitations (not defects of this release)

* **Electron 37** ships as is. The upgrade to a currently supported Electron (and `npm audit` clean-up of build tooling) is the first item of **2.8.0** — see `docs/To-Do.md`.
* **No in-app backup / restore screen yet.** Only the automatic copy before each data migration. Copy `erp.db` yourself regularly (CHG-030 in `docs/To-Do.md`).
* **"Paid" is a stored label, not a lock.** If you later add, change or delete a payment of an invoice that was marked paid by the settle step, or edit the invoice, its status is recalculated from its linked payments.
* **Payment reminders:** the reminder scan still decides "paid" by the payment's remark text. Keep customer reminders switched off until the scan is rewritten to use linked payments (CHG-031 in `docs/To-Do.md`).
* The print job does not yet carry the paper size to the printer driver (you choose the paper in the dialog and load it in the tray) — to be verified with a real test print.
* Overpaid invoices, duplicate manual entries and unlinked payments found in older data are **reported, not changed** (owner decision) — see `docs/migrations.md`.
* Windows only; the installer is not code-signed.

---

## Compatibility

* Database schema version **6** (was 1). Older databases are migrated automatically; **do not open a 2.7.0 database with an older build** (restore the backup instead).
* Needs no internet for core functionality (Marathi transliteration of new product names still uses the internet when available).

Full technical detail: `docs/migrations.md` (data migrations), `docs/features.md` (feature catalog), `docs/testing.md` (tests and tools), `docs/code_review_findings.md` (audit and status of every finding).
