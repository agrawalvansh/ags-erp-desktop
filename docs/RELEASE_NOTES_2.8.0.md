# AGS ERP Desktop 2.8.0 — Release notes (in progress)

**Previous version:** 2.7.1 · **Platform:** Windows (installer), data stays 100 % local in one SQLite file.

*This file grows as the 2.8.0 items are finished. Planned for the same release but **not done yet**: a change to the accounts list (the owner will specify it; see `docs/To-Do.md` N8).*

---

## ⚠️ Upgrading — read this first

* **Install 2.8.0 over 2.7.1 (or 2.7.0).** The first start adds three columns to the quick-sales table (migration **v7**, takes a moment, changes no existing data). The app keeps the usual temporary safety copy `erp.db.pre-migration` while it runs and removes it afterwards.
* **A data file from before 2.7.0 can no longer be upgraded by this version.** If the app says *"This data file is from an older version … Open it once with version 2.7.1 first"*, install 2.7.1, start it once on that file, then install 2.8.0. The message appears **before anything in the file is touched**, so nothing is lost. (The shop's live file is already on 2.7.x, so it is not affected.)
* Back up as always: close the app and copy `erp.db` (`%APPDATA%\ags-erp\`) before upgrading.

## What's new

### Quick Sale: optional customer details
* Below the title bar of a Quick Sale there are now three optional boxes: **Customer Name**, **Mobile Number**, **Address**. Nothing is required; a normal quick sale works exactly as before.
* They are **saved with the quick sale** (the same sale reopened from the list shows them, and editing one of them enables Save). No customer account and no ledger entry is created — this is still a "no account" sale.
* **Print / PDF:** when at least one of the three is filled, the PDF shows it **on the left under "BILL TO"**, exactly like the invoice; *QS Number* and *Date* stay on the right. When all three are empty the PDF is **identical to before** (no "BILL TO", no "Walk-in Customer"). Long names and addresses wrap inside the left column on **A5 and A4**; the table always starts below them, and the note / totals keep together on the same page.
* The Quick Sales list search also finds a sale by customer **name, mobile or address**.
* **Look:** the three labels use the same dark colour, size and weight as the "Product Name" label. In the Quick Sale PDF the **BILL TO** and **QS DETAILS** captions, and in the Invoice PDF the **BILL TO** and **ESTIMATE DETAILS** captions, are now the same size (9 pt on A5, 10 pt on A4, was 7 / 8 pt) and **black** (was grey), so the two documents match.
* The values are cleaned by the backend: blanks collapsed, at most **100 / 20 / 300** characters (name / mobile / address). No format is enforced on the mobile number (the invoice has none either).

### Quick Sale → Invoice: "Convert to Invoice"
* A **saved, unchanged** Quick Sale now has a **Convert to Invoice** button next to *Print Quick Sale*. A popup explains what will happen; **Convert** opens a new Invoice (Estimate) with the **lines copied** (product, size, packing, quantity, rate) plus the **remark** and the private-note flag. The date is today's.
* **The customer is not copied** (not even the name / mobile / address typed on the quick sale). A blue bar on the invoice says so; the items stay visible, the "add item" form is locked until a customer is chosen. The user then **selects an existing customer, or types a new name and uses the existing "Customer Not Found → Add New Customer" popup** (unchanged — verified with the copied lines).
* **Saving the invoice does the rest, in one step:** the invoice is created the normal way (E-number, customer ledger entry, status "Awaiting payment"), items that are **not in the Price List yet** (hand-typed on the quick sale) are **added to the Price List** with the quick-sale rate, and the **Quick Sale is deleted automatically**. If anything fails, nothing changes — the quick sale stays.
* **If the user leaves the invoice without saving, the Quick Sale stays** and can be converted again; no invoice and no product is created before the save. Leaving with copied lines warns "Unsaved Changes".
* **The Price List is never overwritten by a conversion.** A product that already exists keeps its name and price even if the quick sale sold it at another rate (the invoice line keeps the quick-sale rate). This differs on purpose from typing a line on the invoice, where a different rate updates the Price List.
* A hand-typed name is added to the Price List exactly as it was saved ("Parle-G" stays "Parle-G").
* No database change. Under the hood `invoices:create` accepts an optional `source_qs_id` and per-line `new_product`; no new channel.

### Clean-up: migrations v1–v6 removed from the code
* They ran on every real database in 2.7.0 / 2.7.1, so their code (and the one-off tests and the whole-rupee report that only served them) was deleted. A brand-new database now gets its final table layout directly. The numbering **continues at v7**. Old code stays in git history (see `docs/migrations.md` → *Migration history*).
* The start-up check is also stricter in one place: a file that is merely **one version behind** is never "reset to 0" any more — it just runs the pending migration(s).

### Technology upgrade (all packages to the latest stable versions)
* **Electron 37 → 45.6.0**, electron-builder 24 → 26, Vite 6 → 8, better-sqlite3 12 → 13 (SQLite 3.54), React 19.1 → 19.3, React Router 7.8 → 7.18, Tailwind 4.1 → 4.3, lucide-react 0.x → 1.x and the smaller libraries — one package at a time, each only after the full test suite was green. Security audit: **36 issues (2 critical) → 7**, all of them in electron-builder's build-time tools (not part of the app). ESLint stays on version 9 (its plugins do not support 10 yet).
* **For you:** nothing changes on screen except a few pixels of icons / toasts from the new library versions. **Build PCs need Node 22.12 or newer.** Build the installer on your other laptop as before.
* New: the built app (real `main.cjs` + the Vite build) and the packaged app each have a smoke test; the full list of versions, configuration changes, findings and **new-feature ideas** is in `docs/dependency-upgrade-2026-12.md`.

## Checks
* Unit tests 177 / 177, 17 integration suites (incl. seven window suites — two of them run the **real Quick Sale and Invoice screens** with real key presses against the real backend on a temporary database), lint 0 errors, accessibility lint clean, the renderer builds. `npm run report:prod-readiness` on a copy of the migrated shop database, before and after the v7 upgrade: **0 FAIL**.
* **Start-up / migration test** (`npm run test:integration:startup`): a new file, a second start, a v6 copy (runs only v7 — data kept, no backup copy), a file older than v6 (refused, byte-identical), a v7 file with a missing column (healed). Rehearsed on copies of the real databases: the migrated shop copy upgrades cleanly (39 quick sales kept, details empty); the untouched 2.6.x original is refused and unchanged.
* The PDF layout was swept (A5 and A4, 1–40 items, notes, very long names / addresses): no line outside the page or below the margin, no blank page, NOTE / totals together, the table below the customer block. Each new rule was broken on purpose once to prove a test fails.
* **Known limit (same as the invoice):** the customer name / address print in the standard PDF font, so **Marathi (Devanagari) typed there will not render correctly** — the Marathi font is only used for product names with "Print Product Names in Marathi". Say if the customer block should support Marathi too (a follow-up).
* **Still needs the owner:** manual checks N12 / N13 in `docs/testing.md` and one real print (A5 and A4) of a quick sale with customer details.
