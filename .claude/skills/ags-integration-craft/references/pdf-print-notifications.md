# PDF, print and notifications

Contents: how printing works here · rules · notifications · what is not verified

Sources: the repo itself (`shared/printPdf.js`, `main.cjs`, `src/modules/*/generate*PDF.js`), Electron `Notification` page (full text) and the Electron notifications tutorial. Corrected after review-3-dev F6 and F9: the first version of this file described Electron APIs the app does not use.

## How printing works here
1. PDFs are built **in the renderer** with jsPDF and autoTable (`src/modules/invoice/generateInvoicePDF.js`, `quick-sales/generateQuickSalePDF.js`, `orders/generateOrderPDF.js`, and the ledger PDFs). The Devanagari font is registered inside the PDF code (`NotoSansDevanagariBase64`), so Marathi text is embedded.
2. The PDF travels to the main process as base64 over IPC (`print:pdf`), which writes a temp file and calls `PDFtoPrinter.exe` through `shared/printPdf.js` (from `node-pdf-printer`). Saving a PDF uses the same bytes.
3. `PDFtoPrinter.exe` answers exit code 0 even when the printer does not exist or the file is missing; `shared/printPdf.js` already works around this (read its header comment before changing it).
Electron's own `webContents.printToPDF` and `webContents.print` exist but **the app does not call them**; a design that proposes them is a new print path and needs the owner's approval and tests on the real printer.

## Rules
- One PDF code path per document; a second one for the same document is a duplicate to remove. The shared print dialog (`PrinterSelectionModal` + `usePdfActions`) serves every page; the WhatsApp option is planned inside it.
- The PDF is the brand surface: a look change on a printed document is shown to the owner and approved first, like a screen.
- Test with real data shapes: long names, Marathi, large amounts in Indian grouping, 1 line and 60 lines (page break), A4 and A5. Check the base64 size for a large ledger over IPC.
- Remove the temp file after printing; show the printer's failure as `{ error }` with a readable message; never render or print inside a DB transaction.

## Notifications
- Check `Notification.isSupported()` first (done today). Click handling: `notification.on('click')`; on Windows `Notification.handleActivation` also catches clicks after a cold start.
- **Windows needs an AppUserModelID.** Electron sets it automatically only for Squirrel.Windows; for an NSIS installer (this app: `build.win.target: nsis`, `appId software.amitgeneralstore.desktop`) call `app.setAppUserModelId(<appId>)` in the main process before any window or notification, and test the installed build. `main.cjs` does not call it today, so the payment-reminder toast may not appear or may show an Electron name (medium confidence: needs an installer test). This is a small `fix` change for the owner to approve, not an edit to slip into another change.
- `urgency: 'critical'` only sorts higher in the Action Center and does not stop auto-dismissal. Notification text is built from local data only; duplicates are prevented by the `reminder_key` UNIQUE constraint plus the daily markers.

## Not verified (say so in a design that depends on it)
That the toast fails without the AppUserModelID in the installed build (needs an installer run on a clean profile). Printer behaviour on the shop machine beyond what `smoke:packaged` covers.
