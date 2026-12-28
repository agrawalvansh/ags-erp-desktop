# AGS ERP Desktop 2.8.0 — Release notes

**Previous version:** 2.7.1 · **Platform:** Windows (installer), data stays 100 % local in one SQLite file. **Status: released** (merged to `main` via PR #1; no git tags are used for releases in this project).

*The planned change to the accounts list (`docs/To-Do.md` N8) is **not** part of 2.8.0 — it moves to the next release.*

---

## ⚠️ Upgrading — read this first

* **Install 2.8.0 over 2.7.1 (or 2.7.0).** The first start runs migration **v7**: it adds three columns to the quick-sales table and **rebuilds the invoice-lines table** (`invoice_items`) so that an invoice line can be an ad-hoc item; every existing line is copied unchanged and verified (the migration stops and changes nothing if even one value differs). It takes a moment. The app keeps the usual temporary safety copy `erp.db.pre-migration` while it runs, and **leaves one permanent copy `erp.db.backup-v7-<time>` next to `erp.db`** — keep it until the new version has been used for a while.
* **A data file from before 2.7.0 can no longer be upgraded by this version.** If the app says *"This data file is from an older version … Open it once with version 2.7.1 first"*, install 2.7.1, start it once on that file, then install 2.8.0. The message appears **before anything in the file is touched**, so nothing is lost. (The shop's live file is already on 2.7.x, so it is not affected.)
* Back up as always: close the app and copy `erp.db` (`%APPDATA%\ags-erp\`) before upgrading.
* **Going back to 2.7.1:** close the app, install 2.7.1 and put the `erp.db` you saved before upgrading (or the `erp.db.backup-v7-<time>` file, renamed to `erp.db`) back into `%APPDATA%\ags-erp\`. Do not open an already-upgraded file with 2.7.1.

## What's new

### Invoice: the Price List is only changed when you tick the box (**behaviour change vs 2.7.1**)
* In 2.7.1 typing a different **rate** (or Unit) for an existing product on the Invoice page silently overwrote the Price List, and a typed new name silently created a product. Now a small box appears next to the rate:
  * **Existing product, rate or Unit changed** → **"Update Price List"**, **unticked** by default. Unticked: the invoice line keeps the typed rate (and Unit), the Price List is not touched. Ticked: the rate **and** Unit are written to the Price List (as before).
  * **New product typed** → **"Add to Price List"**, **ticked** by default (as before). Unticked: the item stays on this invoice only, as an **ad-hoc line**.
  * Nothing appears when the line equals the Price List. The hint under the box says exactly what will change. Tab order is Rate → box → Add Item; Enter in Qty / Rate still adds with the current choice.
* Typing the full name + size of an existing product **without** picking it from the list no longer overwrites it silently: it is treated as that product (box unticked).
* A changed Unit with the box unticked is kept on the line itself (stored like an ad-hoc line with the product's code), so it survives saving and reopening.

### Quick Sale: optional customer details
* Below the title bar of a Quick Sale there are now three optional boxes: **Customer Name**, **Mobile Number**, **Address**. Nothing is required; a normal quick sale works exactly as before.
* They are **saved with the quick sale** (the same sale reopened from the list shows them, and editing one of them enables Save). No customer account and no ledger entry is created — this is still a "no account" sale.
* **Print / PDF:** when at least one of the three is filled, the PDF shows it **on the left under "TO"**, exactly like the invoice; *QS Number* and *Date* stay on the right. When all three are empty the PDF is **identical to before** (no "TO", no "Walk-in Customer"). Long names and addresses wrap inside the left column on **A5 and A4**; the table always starts below them, and the note / totals keep together on the same page.
* The Quick Sales list search also finds a sale by customer **name, mobile or address**.
* **Look:** the three labels use the same dark colour, size and weight as the "Product Name" label. In the Quick Sale PDF the **TO** and **QS DETAILS** captions, and in the Invoice PDF the **TO** and **ESTIMATE DETAILS** captions, are now the same size (9 pt on A5, 10 pt on A4, was 7 / 8 pt) and **black** (was grey), so the two documents match.
* The values are cleaned by the backend: blanks collapsed, at most **100 / 20 / 300** characters (name / mobile / address). No format is enforced on the mobile number (the invoice has none either).
* **Fixed in the pre-release review:** opening a saved quick sale and saving it again (for example only to add a customer name) used to change a typed product name such as `Brass Chandan Wati - Plates L/W` into `Brass Chandan Wati   Plates L/W` (hyphens turned into spaces). Typed names are now kept exactly; only legacy code-like Price List names (`miniraj-at-500-gms`) are still shown with spaces.

### Quick Sale → Invoice: "Convert to Invoice"
* A **saved, unchanged** Quick Sale now has a **Convert to Invoice** button next to *Print Quick Sale*. A short popup asks for confirmation ("The N items of QS-n are copied to a new invoice"); **Convert** opens a new Invoice (Estimate) with the **lines copied** (product, size, packing, quantity, rate) plus the **remark** and the private-note flag. The date is today's.
* **The customer is not copied** (not even the name / mobile / address typed on the quick sale). A blue bar on the invoice ("Items copied from QS-n.") marks the copy; the items stay visible, the "add item" form is locked until a customer is chosen. The user then **selects an existing customer, or types a new name and uses the existing "Customer Not Found → Add New Customer" popup** (unchanged — verified with the copied lines).
* **Saving the invoice does the rest, in one step:** the invoice is created the normal way (E-number, customer ledger entry, status "Awaiting payment"), items that are **not in the Price List** (hand-typed on the quick sale, or whose product was deleted from the Price List) are saved on the invoice as **ad-hoc lines** — their own name, size, packing and the quick-sale rate — and the **Quick Sale is deleted automatically**. If anything fails, nothing changes — the quick sale stays.
* **If the user leaves the invoice without saving, the Quick Sale stays** and can be converted again; no invoice is created before the save. Leaving with copied lines warns "Unsaved Changes".
* **The Price List is never touched by a conversion** — nothing is added, changed or brought back (a product that was deleted from the Price List stays deleted). An item that is in the Price List is a normal invoice line at the quick-sale rate (50 in the Price List, 55 on the quick sale → 55 on the invoice, 50 in the Price List). An item that is not in the Price List is an ad-hoc line, shown and printed with the name that was typed ("Parle-G" stays "Parle-G"). On the ordinary Invoice page the Price List changes **only when you tick the box next to the rate** (see *Invoice: the Price List is only changed when you tick the box* above): an existing product defaults to **unticked** (a changed rate or Unit stays on the line), a new product defaults to **ticked** (unticked = an ad-hoc line). This also holds after you retype the name of a copied ad-hoc line or pick a Price List product and change its rate.
* An ad-hoc line can be edited on the invoice like any other (quantity, rate, size…); it stays ad-hoc. In the Marathi print an ad-hoc line is transliterated from its own name (internet needed, as for any item without a stored Marathi name).
* Under the hood `invoices:create` accepts an optional `source_qs_id` and lines may carry `is_temporary` + their own name / size / packing; a normal line must name an existing Price List product (checked by the backend, because the database no longer enforces it). No new channel.
* **Known limit:** the customer name, mobile and address typed on the quick sale are **not** copied and are lost with the quick sale (owner decision); type or pick the customer on the invoice.

### Code review of the release (PR #1): fixes made before shipping
* **A one-off Unit / name / size is never replaced silently.** An invoice line that carries its own data (an ad-hoc line, or a hand-typed quick-sale line) keeps it when it is edited or converted, even if its code happens to equal the code of a Price List product — unless it says exactly what that product says (then nothing is lost and it is a normal line).
* **No more silent cutting of long text.** A hand-typed name over 200 characters or size over 50 is refused with a clear message on save / convert (the quick sale stays); the Quick Sale name and size boxes stop at those lengths. (Real data: the longest name is 31 characters.)
* **Unsaved-change warning** now also covers a line's Unit and ad-hoc data (a Unit-only edit used to be missed).
* **A quick sale of only hand-typed items converts even when the Price List is empty.**
* **Marathi print:** two different items that share a code no longer print each other's Marathi name.
* **"New invoice"** resets the Price List box to its default. The cut of text for emoji is character-safe. The built-app smoke test now really fails (exit code 1) when a check fails. Documentation brought in line with the Price List box.

### Review follow-ups (not in this release, see `docs/To-Do.md` N9–N11)
* The quick-sale page loads a saved sale twice while the Price List arrives; typing into the customer boxes in those first moments can be overwritten (rare).
* Marathi / Devanagari typed as a customer name or address prints wrongly (see *Known limit* below).

### Clean-up: migrations v1–v6 removed from the code
* They ran on every real database in 2.7.0 / 2.7.1, so their code (and the one-off tests and the whole-rupee report that only served them) was deleted. A brand-new database now gets its final table layout directly. The numbering **continues at v7**. Old code stays in git history (see `docs/migrations.md` → *Migration history*).
* The start-up check is also stricter in one place: a file that is merely **one version behind** is never "reset to 0" any more — it just runs the pending migration(s).

### Technology upgrade (all packages to the latest stable versions)
* **Electron 37 → 45.6.0**, electron-builder 24 → 26, Vite 6 → 8, better-sqlite3 12 → 13 (SQLite 3.54), React 19.1 → 19.3, React Router 7.8 → 7.18, Tailwind 4.1 → 4.3, lucide-react 0.x → 1.x and the smaller libraries — one package at a time, each only after the full test suite was green. Security audit: **36 issues (2 critical) → 7**, all of them in electron-builder's build-time tools (not part of the app). ESLint stays on version 9 (its plugins do not support 10 yet).
* **For you:** nothing changes on screen except a few pixels of icons / toasts from the new library versions. **Build PCs need Node 22.12 or newer.** Build the installer on your other laptop as before.
* New: the built app (real `main.cjs` + the Vite build) and the packaged app each have a smoke test; the full list of versions, configuration changes, findings and **new-feature ideas** is in `docs/dependency-upgrade-2026-12.md`.

## Checks
* Unit tests 204 / 204, every integration suite (incl. eight window suites — three of them run the **real Quick Sale and Invoice screens** with real key presses against the real backend on a temporary database), lint 0 errors, accessibility lint clean, the renderer builds. `npm run report:prod-readiness` on a copy of the migrated shop database, before and after the v7 upgrade: **0 FAIL**.
* **Start-up / migration test** (`npm run test:integration:startup`): a new file, a second start, a v6 copy (runs only v7 — data kept, no backup copy when there are no invoice lines), a v6 copy **with invoice lines** (`invoice_items` rebuilt: every row identical including its storage type, fractional quantities kept, permanent backup left), a file older than v6 (refused, byte-identical), a v7 file with a missing column or with the old `invoice_items` (healed). Rehearsed on copies of the real databases: the migrated shop copy upgrades cleanly (39 quick sales kept, details empty); the untouched 2.6.x original is refused and unchanged. **Pre-release review rehearsal (2026-12-02):** a v6 copy built from the shop data (6,591 invoice lines) was upgraded by the real `db.js` → all 6,591 lines identical, integrity ok, `report:prod-readiness` before/after **0 FAIL**. The review also confirmed that a fresh 2.7.1 schema and a fresh 2.8.0 schema are identical for all 20 tables except the three new quick-sale columns.
* The PDF layout was swept (A5 and A4, 1–40 items, notes, very long names / addresses): no line outside the page or below the margin, no blank page, NOTE / totals together, the table below the customer block. Each new rule was broken on purpose once to prove a test fails.
* **Known limit (same as the invoice):** the customer name / address print in the standard PDF font, so **Marathi (Devanagari) typed there will not render correctly** — the Marathi font is only used for product names with "Print Product Names in Marathi". Say if the customer block should support Marathi too (a follow-up).
* **Rehearsal on shop data** (the 23 Nov 2026 `erp-PROD.db` snapshot, brought to v6 with the 2.7.1 code, never the original): the v7 upgrade rebuilt all 6,279 invoice lines identically, invoices / ledger / Price List were byte-identical afterwards, all 371 invoices open, 51 quick sales were converted with the Price List unchanged; `report:prod-readiness` before / after: **0 FAIL**. The built app and the **packaged `.exe`** each pass a smoke test.
* **Still needs the owner:** manual checks N11–N15 in `docs/testing.md`, one real print (A5 and A4) of a quick sale with customer details and of an invoice (also Marathi), a real install of the installer over 2.7.1, and the upgrade check on a copy of the **current** shop file (`schema_version` must be 6).
