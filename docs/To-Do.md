# AGS ERP Desktop — the ONE backlog

*Last updated: 28 December 2026. **2.8.0 is released.** The live status board is `docs/TRACKER.md` (this file keeps the detailed specs). This file replaces the older requirements list, the pasted review prompts and the separate prod-plan documents. Everything that is still to be implemented lives here; what was done is in `docs/RELEASE_NOTES_2.7.0.md`, the status of every audit finding is in `docs/code_review_findings.md`.*

**How to read it:** each table says what, why, who decides and a rough effort (S ≤ ½ day · M ≈ 1–3 days · L > 3 days). "Owner" = a decision or a real-world test only the shop owner can do.

---

## 1. Before / on release day (2.7.0)

| # | Task | Owner / who | Notes |
|---|---|---|---|
| R1 | Rehearse the upgrade on a **fresh copy of the live `erp.db`** and run `npm run report:prod-readiness` with `COMPARE_DB` → **0 FAIL** | Owner + dev | Procedure: `docs/migrations.md` → *Verifying an upgrade yourself* |
| R2 | ~~Owner sign-offs~~ **All done (2026-11-30):** CHG-001, 002, 019, 020, 026 (LI1–LI9), 026b (SL1–SL4, with the added delete guard rail) and 033 (ST1–ST7, also re-verified by database queries) | — | — |
| R3 | Accounts that became settled **after** the approved list: approve them, then `npm run settle:invoices` (dry run first, `APPLY=1`, `CONFIRM_LIVE=YES` for the live file) | Owner | Migration v6 only covers the 19 approved accounts |
| R4 | ~~Version bump to 2.7.0~~ **done** (`package.json`, `package-lock.json`). Still to do: commit, tag `v2.7.0`, GitHub release body = `docs/RELEASE_NOTES_2.7.0.md`, attach the installer | Dev, **only when the owner says so** | Nothing is committed / tagged / pushed automatically. **Installer build:** `npm run build:win` fails on this Windows account ("Cannot create symbolic link" while unpacking the code-signing tools) — enable Windows **Developer Mode** or build from an elevated terminal. Only the unpacked app (`electron-builder --win --dir`, without the exe metadata step) was verified |

## 2. Next release (2.8.0)

| # | Task | Effort | Why |
|---|---|---|---|
| N5 | ✔ **Quick Sale customer details** (optional name / mobile / address, stored, printed like the invoice's TO block) — **verified by the owner (CHG-037, 2026-12-01)**, see `docs/RELEASE_NOTES_2.8.0.md` | — | Owner request; done |
| N6 | ✔ **Migrations v1–v6 removed from the code** (every DB is at v6; numbering continues at v7; a file older than v6 is refused with "open it with 2.7.1 first") | — | Owner request; verified (CHG-036, 2026-12-01) |
| N7 | ✔ **Convert a Quick Sale into an Invoice** — built (CHG-038), reworked in the pre-release review (owner decision 2026-12-02): lines copied, customer left blank, **the Price List is never touched** — hand-typed items (or items whose product was deleted) stay on the invoice as ad-hoc lines (migration v7 also rebuilds `invoice_items`); the quick sale is deleted when the invoice is saved | — | **Needs the owner's checks** (N13 / N14 in `docs/testing.md`) |
| N9 | **Quick Sale load runs twice** (`useEffect([qsId, products])`): text typed into the customer boxes in the first moments after opening a saved sale can be overwritten when the Price List arrives. Fix: load once per `qsId`, read `products` through a ref | S | Pre-release review K1 (low risk, short window) |
| N10 | **Marathi / Devanagari in the TO block** (Quick Sale and Invoice PDFs) prints wrongly — the customer block uses the standard PDF font; the Marathi font is only used for product names | S–M | Pre-release review K2; owner to say whether it is needed |
| N11 | Small clean-ups: `cleanText` can cut a surrogate pair (emoji) at the length limit; the customer name / mobile / address of a converted quick sale are lost with the quick sale (owner chose not to copy them) | S | Pre-release review K3 / K4 |
| N8 | **Show the final balance on the customer and supplier account lists** (owner, 2026-12-26) so nobody has to open each account to see it. Spec: a **Balance** column on both lists (`BuyerAccount.jsx`, `SupplierAccount.jsx`), the same number as the account's own page (maal total − jama total), computed in the `customers:getAll` / `suppliers:getAll` queries (read-only, no schema change); ₹0 shown as settled; **click-to-sort by balance** and an **"only with dues"** filter; the list must keep paging / search / jump-to-edited-row as today. Needs a unit test for the query, an integration test on a copy of real data and a window test of the lists | S–M | **Not part of 2.8.0 — next release** (owner decision 2026-12-26) |
| N1 | ✔ **Done in 2.8.0 (CHG-039, needs the owner's checks D1–D8):** Electron 37 → 45.6.0, electron-builder 24 → 26, Vite 6 → 8, better-sqlite3 12 → 13 and all other libraries — see `docs/dependency-upgrade-2026-12.md`. Original task: **Upgrade Electron** (37 is out of support) and `electron-builder` 24 → 26; `npm audit fix` for vite / react-router / tmp; re-test `better-sqlite3` ABI and the printing path | M | Audit B-01 (owner: "ship Electron 37 now, upgrade in the next release") |
| N2 | **Backups (CHG-030):** keep the pre-migration backup (only the newest), add a weekly backup keeping 4 and a "Backup now / Open backup folder" action; startup `PRAGMA integrity_check` with a friendly recovery dialog | M | Audit C-01 — the shop's only copy of its data |
| N3 | **Reminder scan rewrite (CHG-031):** compute "pending" from **linked payments**, per customer, skip manual rows; then reminders can be switched on safely | M | Audit A-09 — until then keep customer reminders off |
| N12 | **Ideas found by the upgrade** (`docs/dependency-upgrade-2026-12.md`, section "New features found"): paper size to the printer (= N4), `<Activity>` to keep screen state, `useEffectEvent` for the shortcut handlers, tabular digits and styled scrollbars, router error log, `db.explain()` for slow queries, optional React Compiler (79 lint hints listed), trim the unused macOS / Linux SQLite binaries from the installer | S–M each | Not started — pick what is worth doing |
| N4a | ✔ **Passed by the owner (2026-12-01)** — **2.7.1 printing fix — real test print:** install 2.7.1 and print once on the Brother (A5 and A4, invoice + quick sale + order); the app can only confirm that the job reached the Windows queue (`docs/RELEASE_NOTES_2.7.1.md`) | Owner | Done: real prints verified |
| N4 | *Owner passed CHG-023 on 2026-12-01 with printing as it works now (paper chosen in the dialog, tray loaded). Still open as an idea:* **print job carries the paper size (CHG-023):** hand A5 / A4 to the printer driver; needs a **real test print** on the office printer | S + owner | Today the user chooses the paper in the dialog and loads the tray |

## 2b. Planned for release 2.9.0

*Owner decision 2026-12-27: these go into the release after 2.8.0. 2.8.0 stays exactly as tested.*

| # | Task | Effort | Why |
|---|---|---|---|
| T1 | **`created_at` / `updated_at` on the main tables (migration v8)** — `customers`, `suppliers`, `invoices`, both order tables, `quick_sales` and the four ledger tables get both; `products` gets only `created_at`. Filled by database triggers (`shared/timestampTriggers.js`), UTC text like `products.updated_at`; **old rows stay NULL**, invoice `status` changes never count as an update, **no UI in this release**. Full plan: [`docs/created-updated-at-implementation.md`](./created-updated-at-implementation.md) (all owner questions answered) | M | Owner request; v8 is appended after v7, which stays frozen once 2.8.0 ships |
| T2 | The accounts-list balance column (see **N8** above) is also marked "next release" — **decided 2026-12-28: N8 goes into 2.9.0** (page P1, with the new grid) | S–M | Owner request 2026-12-26 |

## 3. Features requested by the owner (not started)

| # | Request | Effort | Notes |
|---|---|---|---|
| F1 | **GST:** GST number on customers / suppliers, GST rate per product, CGST / SGST / IGST on invoices (needed for tax compliance) | L | Needs a data-model design (schema migration v8+) and an owner decision on rounding |
| F2 | **Stock:** quantity on hand per product, decreasing on invoices / quick sales, increasing on supplier orders | L | Design first (negative stock? opening balance?) |
| F3 | **Payment reminders per invoice** (switch on / off on a special invoice, and per account), and let the reminder-days box be cleared and retyped | M | Builds on N3 |
| F4 | **Orders pages: "select customer / supplier" exactly like the Invoice page** — ideally one shared component for Invoice, Customer Order and Supplier Order | M | Also removes duplicated code (audit F-01) |
| F5 | **Jama (payment) entry form:** default payment type **Cash** and **today's date** | S | Needs the form's "unsaved changes" check to compare against these defaults, otherwise an untouched form looks edited |
| F6 | **Show the highlight only once** after returning to a list (row highlight must not replay) | S | Related to the `replaceState` item in §4 |
| F7 | **Invoice PDF payment lines:** show just the payment **date** (not "comment (date)") | S | **Owner to confirm the exact wording** — today it prints the remark (or payment type) followed by the date in brackets |
| F8 | Optional "created on / changed on" columns | S | |
| F9 | **Phase 2 — Supplier Bill Scanner (OCR)** | L | Full plan: `docs/bill-scanner-implementation.md` — do not start unless asked |
| F10 | **Phase 2 — Voice input** on the item forms | L | Full plan: `docs/voice-input-implementation.md` — do not start unless asked |
| F11 | **Send on WhatsApp** from the shared print dialog (PDF to the clipboard + opens the customer's chat; one click + `Ctrl+V` + `Enter`) | M | Plan: `docs/whatsapp-send-implementation.md`. **Scheduled 2026-12-28:** inside cluster C3 Sales documents after the Invoice work, release 2.10.0 (tracker epic E7) |

## 4. Known gaps and decisions left open on purpose

| # | Item | Decision / next step |
|---|---|---|
| D1 | **13 overpaid invoices** (payments exceed the total) in older data | Reported by the readiness report, **not changed**. Owner to decide per invoice |
| D2 | One customer account with **duplicate manual ledger entries** (the old number clash) | Not changed; review with the owner |
| D3 | **Unlinked payments** (not tied to an invoice) in older data | Not changed; they count in the ledger balance but not in an invoice's status |
| D4 | Supplier ledger amounts with decimals; order advances tied to their order by **remark text** (`Order O-C-n`) | Would need a `linked_order_id` column (audit A-04 / A-15) — design + migration |
| D5 | **"Paid" is a stored label, not a lock** for invoices settled by migration v6 / the settle script | By design; changing a payment or the invoice recalculates the status from linked payments |
| D6 | `window.history.replaceState` used in 6 places (Customer / Supplier lists, Customer / Supplier Order lists, Invoice, Quick Sale) instead of `navigate(..., { replace: true, state: {} })` (audit E-10) | Not a one-line change: the scroll-and-highlight effect keeps its timers in the effect, and navigating re-runs the effect and cancels them. Move the timers into a ref first, then switch |
| D7 | `react-hooks/exhaustive-deps` warnings (29) | Not reviewed one by one; some are intentional (effects that must run once). Fix or annotate them when touching those files |
| D9 | ~~Selling a line at another rate overwrites the Price List price (audit E-03)~~ **changed in 2.8.0** (owner, 2026-12-04): the Price List changes only when the box next to the rate is ticked. The ledger balance / PDF balance **follow the filter** (audit E-06) | E-06 **kept on purpose** — owner decision 2026-11-30 (the filtered balance is the requirement) |
| D8 | Tracked sample database `docs/erp.db` (test data only) | Owner decision (audit I-01) — keep real data out of the repository |

## 5. Open items from the production-readiness audit

*(See `docs/code_review_findings.md` §0 for the status of every finding; the ones still open are listed here with their audit ID.)*

| Audit ID | Status | What remains |
|---|---|---|
| A-04 | Partly | Supplier handlers have no linked-order guard; customer bulk delete still removes linked payments; linkage still from remark text |
| A-05 | Partly | No type-to-confirm, no automatic backup, orders deleted in a non-atomic loop |
| A-08 | Partly | Manual ledger amounts, supplier handlers, required fields on customer / supplier create, `payment_type`, paging params, raw SQL error text |
| A-09 | Open | Scanner still decides "paid" by remark text — keep customer reminders off |
| B-01 | Open | Electron / electron-builder upgrade, `npm audit` |
| C-01 | Partly | No startup integrity check, no scheduled backup, no restore screen (CHG-030 deferred) |
| E-01 | Partly | About 15 call sites still ignore `{error}` (Invoice customer / product creation, Notifications, detail-page inline calls) |
| E-07 | Partly | `AddSupplierAccountEntry` amount is a plain number box (decimals blocked) |
| E-08 | Open | Saving a product still waits for the network transliteration |
| A-11 | Partly | No unique index; a blank manual number still consumes an invoice number |
| A-12 | Open | Customer still picked by exact name |
| A-13 | Partly | Customer ids are `max+1`; some notifications linger until the next scan |
| A-14 | Open | Deleting an order from the list keeps its advance silently |
| A-15 | Open | Order ↔ payment link is still the remark text (needs `linked_order_id`) |
| A-16 | Open | Payment-type lists differ between pages |
| A-18 | Open | Quick sales older than 30 days are still deleted daily |
| A-19 | Open | Status recalculation still runs after the transaction |
| A-20 | Partly | Handlers do not validate `YYYY-MM-DD` |
| A-21 | Partly | `customers:getAll` sort allow-list still wrong |
| A-22 | Open | Two diverging transliteration copies; the batch can store the English word |
| A-23 | Open | Opening an old product regenerates its code; Save forks it |
| B-02 | Open | No `sandbox`, CSP, navigation / window-open / permission handlers |
| B-03 | Partly | Fixed temp file name (same-name prints collide) |
| B-04 | Open | DB opens before the single-instance lock |
| B-05 | Open | No persistent log / diagnostics |
| B-06 | Partly | Product names still go to the transliteration service |
| C-02 | Partly | Safety net still re-runs all migrations on any missing column; no newer-schema refusal |
| C-03 | Open | Money is REAL, no CHECK constraints |
| C-04 | Open | Unbounded reads, missing indexes (fine at shop size) |
| E-10 | Partly | `window.history.replaceState` still used in 6 places (see To-Do D6) |
| E-13 | Partly | Detail pages and lists still use `data || []` / `res.data || res` |
| E-14 | Open | Deleting a payment has no confirmation |
| E-15 | Open | Reminder copy contradicts the scanner |
| E-16 | Partly | F5 still reloads the window |
| E-18 | Open | Dead inline-edit code in both detail pages |
| E-19 | Open | Client-side paging of whole tables (fine at current size) |
| E-20 | Partly | PDF font registration copied per PDF; no shared PDF kit |
| F-01 | Partly | Add-item form ×4, pagination, status chips still duplicated |
| F-02 | Open | `ipcHandlers.js` still one closure |
| F-03 | Partly | Stale `asarUnpack`, ISC licence field, relative icon path, no signing / update path |
| G-01 | Open | Generic palette classes remain |
| G-02 | Partly | A few local money formatters remain |
| G-03 | Partly | Esc / backdrop can cancel while deleting; unsaved-changes dialog order; many hand-rolled modals |
| G-04 | Open | Low-contrast greys remain |
| G-05 | Partly | Dropdown keyboard model, contrast |
| G-06 | Open | Ctrl+F / P / F5 swallowed on pages without a handler; "Estimate" wording |
| G-07 | Partly | Add-item form, pagination, not-found screens, status chips duplicated |
| A-24 | Open | Invoice time re-stamped on every save |
| A-25 | Open | Junk products from `ensureProduct` |
| A-26 | Partly | Product form still rejects selling ≤ cost |
| A-27 | Open | Hyphens replaced in product names on load |
| A-28 | Open | Next-id preview can go stale; counters never reuse numbers |
| A-29 | Partly | Notification text rounding differs between code paths |
| B-07 | Open | AppUserModelId, before-quit DB close, min window size |
| B-08 | Open | Temp PDF deleted after 30 s even if still printing |
| C-05 | Open | Quick-sale cleanup uses UTC date |
| C-06 | Open | `IN (?,…)` lists not chunked |
| D-01 | Partly | Batch runs every launch / hour, word by word |
| E-21 | Open | Refs read during render ("Adding…" label) |
| E-22 | Open | Dead print CSS, exported `Layout`, GST field, `VoiceInput` line in design.md |
| E-23 | Open | Post-delete 500 ms navigation timer not cleaned up |
| E-24 | Partly | Negative subtotals allowed |
| E-25 | Open | Delete-account copy mentions "drafts" |
| G-08 | Open | Layout archetype drift, no minimum window size |
| G-09 | Open | Toast / status copy not unified |
| G-10 | Open | No unsaved-changes guard on the product form |
| G-11 | Open | Terminology drift (Estimate / Invoice, Maal / Jama) |
| I-02 | Open | `design.md` still lists `VoiceInput.jsx` |

## 6. Tooling and housekeeping

| # | Task | Effort |
|---|---|---|
| T1 | De-duplication work package WP7: ledger detail pages, order pages, list pages, PDF helper, split `ipcHandlers.js` by domain (audit F-01, F-02, E-20) | L |
| T2 | CI that runs `npm test`, `npm run lint`, `npm run lint:a11y` on every push (the integration suites need Electron — run locally or on a Windows runner) | S |
| T3 | Run the five window suites (sidebar, ledger-layout, date-input, dialog-focus, paper-dialog) before every release — they open real windows | — |
| T4 | Code signing for the installer and an update strategy (there is no auto-update) | M |

## 7. What happened to the old requirement lines (traceability)

The previous To-Do list was a raw list of owner requests. Each line was checked against the code:

| Old line | Result |
|---|---|
| Prevent double click on all buttons | **Done for Save** on Invoice, Quick Sale, Customer / Supplier Order (single-flight guard, key repeat ignored), Add Item and Add Payment (earlier). Other buttons (delete confirmations, list actions): audit A-02 follow-up, see §5 |
| Hide / remove the nav bar over the unit-price dropdown | **Done** — hover sidebar (icon rail that opens over the page), CHG-024 |
| New Payment UI is broken, redesign it | **Done** — CHG-020 (awaiting the owner's final test) |
| Jama entry remark editable, with a link to the connected invoice | Needs an owner check: payments of an invoice are edited on the invoice; manual payments are editable in the ledger (CHG-026) |
| Print only the payment date, not "comment (date)" | **Open** → F7 (wording to confirm) |
| Payment reminder: can't clear the number; enable per account and per special invoice | **Open** → F3 |
| Back button visible after clicking edit | **Done** — CHG-022 (back to the account from the pencil and after delete) |
| Two accounts' invoices should be overdue | Superseded — statuses now come from one function; v5 / v6 re-computed them (CHG-029 / CHG-034) |
| Two notification types "Still pending" and "Overdue" | Existing behaviour; the scan itself is rewritten in N3 |
| Add payment, then add item → status must go back to awaiting | **Done** — every invoice create / update / payment change re-computes the status (`recalculateInvoiceStatus`, one status rule) |
| Swap "Leave" and "Stay on page" | **Open** → S1 below |
| Price List: jump to the edited row beyond page 1 (everywhere) | **Done** for Price List (CHG-005) and the customer / supplier lists (whole list is paged on screen); Orders / Quick Sales lists → D6 |
| Customer credit (Jama) default Cash and today | **Open** → F5 |
| Orders: select customer / supplier like the Invoice page | **Open** → F4 |
| Highlight only once | **Open** → F6 |
| GST, stock | **Open** → F1, F2 |
| Performance | Audit C-04 (unbounded reads, missing indexes) — fine at shop size; see §5 |
| No input validation on IPC handlers | Partly done (rates, amounts, ledger ids, linked invoices); the rest is audit A-08, see §5 |
| `verbose: console.log` on the DB | **Done** — dev only (`isDev` check in `db.js`) |
| Review prompts: overdue pass-2 status, `savedRef` before `navigate`, create-mode `isDirty`, reactive "Adding… / Saving…" labels, payment-save error toast, `replaceState` | **Done:** pass-2 status (one status function), `savedRef` (all 4 delete flows), `isDirty` (both account forms), payment-save errors. **Open:** reactive labels → audit E-21; `replaceState` → D6 |

**S1 (small, open):** in the "unsaved changes" dialog put **Stay on Page** first / as the default and **Leave Anyway** second (audit G-03).

## 8. Rules for working on this list

* One change at a time; every fix gets a test, and a safety rule is broken on purpose once to prove the test fails.
* A data migration follows `docs/migrations.md` rules 7–8 (backup, post-check that throws, tests incl. a real-copy run, readiness report 0 FAIL).
* Authentication / login is out of scope. Phase-2 features (OCR, voice) are only started on explicit request.
* Never write to the live `%APPDATA%` database while testing — use copies.
