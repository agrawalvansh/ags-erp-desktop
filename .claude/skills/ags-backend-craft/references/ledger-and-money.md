# Ledger and money

Contents: money rules · ledger rules · status · reconciliation checks · what the sources do not say

Sources: Modern Treasury "Enforcing immutability in your double-entry ledger" and Square "Books" (full text; vendor blogs, medium confidence); the project's own `CLAUDE.md` invariants and owner decisions (authoritative here).

## Money
- Payments, ledger amounts, charges and advances: **whole rupees**, integer. A decimal is refused with a message in the backend **and** in every amount box (decision D-3: supplier equals customer). Never rounded or dropped silently.
- Rates up to 2 decimals, quantities 3, line amount 3 decimals, invoice total rounded **once**, half-up, in `shared/invoiceTotals.js`. The renderer never decides a stored total.
- Format with `Intl.NumberFormat('en-IN')` for Indian grouping (lakh, crore); set fraction digits to 0 explicitly for whole rupees (the MDN page does not state INR defaults; verify the output in a test).

## Ledger
- Append-only in spirit: both vendor posts correct mistakes with a reversing or adjusting entry and keep the trail; Square has no update statements except on one mutable summary table. Neither post describes the enforcement mechanism, so **the trigger layer here is this project's own design**, not a vendor recipe.
- Linked entries (invoice Maal row, order advance Jama row) are immutable; edits and deletes redirect to the parent invoice or order. Enforced in handlers and by DB triggers.
- Identity: manual entry = row id + customer/supplier; invoice row = invoice number AND customer. The same ledger number is used by several customers.
- A pending-then-posted model (Modern Treasury: mutable while pending, immutable once posted) is an option if drafts are ever needed; not used today.

## Status
`awaiting_payment -> partially_paid -> paid`, `overdue` computed from `payment_due_days` when there is no full payment. Only `computeInvoiceStatus` turns payments into a status. Invoice status is a state machine kept separate from the ledger rows (judgement; no source read covered it).

## Reconciliation checks worth having (judgement; neither vendor describes a job)
Per customer: the sum of Maal minus Jama equals the balance shown; per invoice: payments linked to it sum to the amount that produced the status; no ledger row without its parent. Put them in `scripts/prod-readiness-report.cjs` style read-only reports run against a copy, not in the app loop.
