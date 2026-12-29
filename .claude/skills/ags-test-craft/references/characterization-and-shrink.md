# Characterization tests (pin what the code does today)

Contents: what they are · steps · what to assert in this app · surprising behaviour · when they are replaced

Source: Michael Feathers, "Characterization testing" (read in full). Applying it to the shrink is this project's practice (not stated by Feathers).

## What they are
Tests that record what the code **actually does**, not what it should do. The app has run in production for a long time, so its current behaviour is its specification until the owner says otherwise.

## Steps (Feathers)
1. Get the code under a test harness: break just enough dependencies (use a temporary DB; call the handler through its channel function).
2. Write a test with a placeholder name and a dummy expected value.
3. Run it; the failure message shows the real result.
4. Paste the real result in as the expected value.
5. Rename the test to say what was observed. Repeat for each input class: normal, edge, error.

## What to assert in this app
- Handlers: the returned `{ success }` / `{ error }` shape, the rows written (invoice, items, ledger entries, document-sequence counters), the status after a payment, linked-entry refusals.
- Money: totals for awkward lines (3-decimal quantities, 2-decimal rates), half-up rounding, whole-rupee payments, refused decimals.
- Screens (only where no lower level sees it): the visible result of the action and the messages, not the component tree.
- Every real difference between two copies you intend to merge (customer vs supplier): one test each, so the merge cannot flatten it silently.

## Surprising behaviour
Do not auto-fix it and do not auto-call it a bug. Keep the test, write a question for the owner ("supplier ledger accepts paise today; D-3 says whole rupees"). The test documents it until the decision is made; the later change edits it on purpose.

## Prove it bites
After the tests are green on untouched code, change one line inside the code you will move (flip a comparison, drop a field). At least one test must fail. If none does, add assertions; do not proceed. Revert the line.

## When they are replaced
When the owner decides the intended behaviour, an intent test replaces the characterization test in the same file and the change records it (EDIT, with the criterion id). Characterization tests of a shrink stay locked (PRESERVE) until the change closes.
