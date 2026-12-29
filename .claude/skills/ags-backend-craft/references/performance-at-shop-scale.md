# Performance at shop scale

Contents: what matters · what does not · measured gaps here

Source: better-sqlite3 `docs/performance.md` and API docs (full text). Shop-scale judgement is this project's.

## What matters
- **Indexes** on foreign-key child columns and on columns used to filter lists (party, date, document number). Known missing here (audit 2026-12-27): `customer_order_items(order_id)`, `supplier_order_items(order_id)`, `*_jama_account(jama_remark)`, `supplier_maal_account(maal_invoice_no)`. Adding an index is an appended migration.
- **Prepare once, reuse.** Create statements outside hot loops (better-sqlite3 documents no built-in statement cache).
- **Batch writes in one transaction**; avoid one transaction per row.
- **No N+1:** compute balances and totals with one JOIN or GROUP BY, not a query per row.
- **Page lists** with LIMIT; `.iterate()` for large streams, `.all()` only for bounded results. Today the price list and party lists load whole and page on screen: fine at thousands of rows, revisit with a measured number.

## What does not matter at this scale
`pluck`/`raw`/`expand` micro-tuning on small results, `cache_size` tuning before profiling, WAL's small read penalty.

## Measure first
Time the real handler on the copy of real data before changing anything; record before and after in the slice report. Never optimise a path that was not shown slow.
