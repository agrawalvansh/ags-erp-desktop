# Ledger and money

Contents: money rules · ledger rules · status · reconciliation checks · what the sources do not say

Sources: Modern Treasury "Enforcing immutability in your double-entry ledger" and Square "Books" (full text; vendor blogs, medium confidence); the project's own `CLAUDE.md` invariants and owner decisions (authoritative here).

## Money
The rules (whole rupees for payments, ledger amounts, charges and advances; rate and quantity precision; one half-up rounding in `shared/invoiceTotals.js`; the renderer never decides a stored total; a decimal is refused, never rounded silently, decision D-3) live in `ags-erp-knowledge/references/invariants.md` only. Added here:
- Formatting helpers are in `src/utils/formatMoney.js` (`formatWhole`, `formatRupees`, `formatRate`, `formatRateRupees`, `formatExact`, `plainNumberText`); there is no single `formatMoney`. Rates and exact amounts keep decimals on purpose.
- `Intl.NumberFormat('en-IN')` groups in lakh and crore (MDN example). Show 0 decimals only where the data is whole: legacy supplier rows carry paise (the ledger PDF layout test says "with paise as before"), and rounding them for display hides a real difference.

## Ledger
- Append-only in spirit: both vendor posts correct mistakes with a reversing or adjusting entry and keep the trail; Square has no update statements except on one mutable summary table. Neither post describes the enforcement mechanism, so **the trigger layer here is this project's own design**, not a vendor recipe.
- Linked entries (invoice Maal row, order advance Jama row) are immutable; edits and deletes redirect to the parent invoice or order. Enforced in handlers and by DB triggers.
- Identity: manual entry = row id + customer/supplier; invoice row = invoice number AND customer. The same ledger number is used by several customers.
- A pending-then-posted model (Modern Treasury: mutable while pending, immutable once posted) is an option if drafts are ever needed; not used today.

## Status
`awaiting_payment -> partially_paid -> paid`, `overdue` computed from `payment_due_days` when there is no full payment. Only `computeInvoiceStatus` turns payments into a status. Invoice status is a state machine kept separate from the ledger rows (judgement; no source read covered it).

## Reconciliation checks worth having (judgement; neither vendor describes a job)
Per customer: the sum of Maal minus Jama equals the balance shown; per invoice: payments linked to it sum to the amount that produced the status; no ledger row without its parent. Put them in `scripts/prod-readiness-report.cjs` style read-only reports run against a copy, not in the app loop.
