# Dialogs and focus

Contents: rules · destructive actions · in this app

Sources: W3C APG "Dialog (modal)" pattern (full text, high confidence). The app already has `src/utils/dialogFocus` and the `dialog-focus` and `paper-dialog` window suites.

## Rules (APG)
1. On open, focus moves inside the dialog; Tab and Shift+Tab cycle inside it.
2. Escape closes it. A visible Close or Cancel button exists.
3. On close, focus returns to the element that opened it (unless it no longer exists).
4. Mark `aria-modal="true"` only if the content behind is really inert and covered. Give the dialog an accessible name.
5. For a large dialog, put initial focus on a heading or the first paragraph (`tabindex="-1"`) so the start of the content is not scrolled out of view.

## Destructive confirmations
Initial focus goes to the **least destructive** button (Cancel). Confirm only money-destructive actions (delete an invoice, remove a ledger entry); do not confirm routine saves. The text says what will be deleted and that it cannot be undone.

## In this app
About 53 hand-rolled modal usages exist (`DeleteConfirmModal`, `NavigationWarningModal`, `PrinterSelectionModal`, many inline). The shrink target is one modal primitive that implements rules 1-5, and thin wrappers for confirm and form dialogs. The overlay is solid (no glass blur). Change them together with the cluster that owns the screens, with the demo approved first; the dialog-focus suites are the safety net.
