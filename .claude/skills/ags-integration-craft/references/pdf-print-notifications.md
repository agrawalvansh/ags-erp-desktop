# PDF, print and notifications

Contents: PDF and print options · rules here · notifications · not verified

Sources: Electron `webContents` page (printToPDF and print options; the fetch tool returned a summary, medium confidence), Electron `Notification` page (full text).

## PDF and printing
- `webContents.printToPDF(options)` returns a Promise of a Buffer. Options that matter for invoices: `pageSize` (A4, A5, Letter, custom in inches), `margins`, `printBackground` (false by default: set it true or coloured areas disappear), `landscape`, `preferCSSPageSize` (true makes the CSS `@page` size win), `displayHeaderFooter` with `headerTemplate`/`footerTemplate` (classes `pageNumber`, `totalPages`, `date`, `title`).
- `webContents.print(options, callback)`: `silent: true` skips the dialog and uses the system default printer unless `deviceName` (the system printer name, not the display name) is given; one of `pageSize` or `usePrinterDefaultPageSize` must be set or it errors; the callback receives `(success, failureReason)`: always show `failureReason`.
- Here: PDF generation lives in `shared/printPdf.js` and the per-document `generate*PDF.js` files; print IPC is in `main.cjs`; the shared dialog is `PrinterSelectionModal` + `usePdfActions`. The PDF is the brand surface: a look change on a printed document is shown to the owner and approved first, like a screen.
- Test with real data shapes: long names, Marathi text, amounts in Indian grouping, 1 line and 60 lines (page break), A4 and A5. Keep the rendering path single: a second PDF code path for one document is a duplicate to remove.
- Do the rendering outside the DB transaction and surface failures as `{ error }` with a readable message.

## Notifications
- Check `Notification.isSupported()` first (done today). Click handling: `notification.on('click')` per object; on Windows `Notification.handleActivation` also catches clicks after a cold start.
- Windows details: `id` maps to the toast tag, `groupId` to the group; `urgency: 'critical'` only sorts higher in the Action Center and does not stop auto-dismissal. Renderer code should use the web Notifications API; main-process code uses Electron's class.
- Notification text is built from local data only. Duplicate prevention is the `reminder_key` UNIQUE constraint on the `notifications` table plus the daily markers.

## Not verified (say so in a design that depends on it)
Whether Windows toasts need an AppUserModelId or shortcut in the packaged build (the page does not say; test in the installer build). Silent-printing permissions and defaults for copies/scale. PDF metadata and font embedding options.
