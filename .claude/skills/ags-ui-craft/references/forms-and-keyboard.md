# Forms and fast data entry

Contents: rules · money fields · errors · keyboard · not stated

Sources: GOV.UK Design System "Text input" and NN/g "Web form design" (both full text); MDN `Intl.NumberFormat`. The shop-counter specifics are judgement.

## Fields
- One column; label visible above the field, sentence case, no colon; no placeholder as a label or hint (both sources).
- Size the field to the expected input; list the most common option first; explain the format before the error (NN/g).
- Mark optional fields, keep them few; no Reset/Clear button; Cancel has less visual weight than the primary action (NN/g).
- Test the Tab order: it follows the order a person fills the form in (NN/g); at the counter, the item-entry order is product, quantity, rate, add.

## Money and quantity fields
- GOV.UK: avoid `type="number"` (scroll can change the value, no feedback on invalid input); use `type="text"` with `inputmode="numeric"` for whole numbers and `inputmode="decimal"` for decimals. This matches the app's `WholeNumberInput` and `RateInput`.
- Do not use `maxlength` (it blocks without telling the user and blocks pasted formatting); do not block paste.
- Show the unit in the label as well as any prefix ("Amount received (Rs)"): screen readers do not read prefixes.
- Whole rupees only for payments, ledger amounts, charges and advances: a decimal gets an inline error, never a silent rounding (D-3).
- Display with the helpers in `src/utils/formatMoney.js` (`formatWhole`, `formatRupees`, `formatRate`, ...; they use `en-IN` grouping). Whole-rupee display only where the data is whole: legacy supplier rows carry paise and keep their decimals. Verify INR output in a test (the MDN page does not state INR defaults).

## Errors
Message above or next to the field, naming the cause and one action, in the patterns GOV.UK uses: "Enter the amount received", "Amount must be a whole number, like 500", "Quantity must be 0.001 or more". Keep what the user typed; do not signal by colour alone (NN/g); move focus to the first error on submit (judgement).

## Keyboard
Enter in a single-line field moves to the next field or submits the add-item row (one rule per form, stated in the demo); Esc cancels an open dialog or inline edit; a saved action returns focus to where it started. Shortcuts already exist in `useGlobalShortcuts`: reuse, do not add a second mechanism.

## Not stated by the sources
When to validate (on blur, on change, on submit) and tab-order conventions for accounting forms: the pages do not say. Rule used here (judgement): validate on blur for format, on submit for the whole form; never while the user is still typing.
