# Tables and grids (list pages)

Contents: rules · keyboard · headless table library · for this app

Sources: NN/g "Data Tables" and W3C APG "Grid pattern" (both full text, high confidence); TanStack Table v8 intro (full text; version and React 19 support not stated).

## Rules (NN/g)
1. First column is a human-readable identifier (invoice number, party name), not a generated id.
2. Order columns by importance; keep related columns adjacent. Numbers right-aligned with `tabular-nums` (judgement, widely used; NN/g page does not state it).
3. Freeze the header row, and the identifier column when the table scrolls sideways.
4. Filters are quick, visible, and show clearly when active ("3 filters"). Column hide/reorder must work without drag and drop and show a "N hidden" indicator.
5. Row actions: one or two inline; more go in a menu. Batch actions: checkboxes plus a toolbar, with select-all.
6. Do not edit deep records in a modal over the table: users need the neighbouring rows. Prefer inline edit for narrow tables (the row must look different in edit mode) or a non-modal side panel. Cards hurt comparison: use dense rows.
7. Design for the four tasks: find by criteria, compare, view/edit/add one row, act on records.

## Keyboard (APG)
A data grid is one Tab stop: Tab enters and leaves; arrow keys move between cells, Home/End to row ends, Ctrl+Home/End to grid ends. Enter or F2 starts editing a cell, Escape cancels. A plain read-only table needs none of this: do not turn every list into an ARIA grid; use a real `<table>` with sortable headers and a clear focus order (judgement).

## Headless table library (TanStack Table): undecided
It supplies logic only (sorting, filtering, grouping, row selection; the intro says no markup or styles), so every page still writes its own markup and Tailwind classes; the gain is shared state logic, not fewer JSX lines. Pagination, column visibility and virtualization details, the current version, bundle size and React 19 support were **not stated** in the pages read. TanStack Table is on the owner's pre-approved install list *after* the package is read in a scratch folder and its version pinned (standing owner rule). **Default: build a hand-written shared `DataTable` first** (sort, search, paging, highlight: what the 13 list pages repeat today), which removes most of the duplication without a dependency; re-ask the owner only if the sort/filter logic grows. Decide at the first list-page cluster's G1 and show both in the demo.

## For this app
The list pages repeat search, sort, page and "jump to edited row" state: that is the first thing to extract (a hook or one component). Money columns use `formatMoney`. Long names and Marathi text must wrap or truncate with a title, never push columns. Frozen: the Jama | Maal side-by-side ledger layout.
