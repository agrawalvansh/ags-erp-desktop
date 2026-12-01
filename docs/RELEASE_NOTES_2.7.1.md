# AGS ERP Desktop 2.7.1 — Release notes

**Previous version:** 2.7.0 · **Type:** printing fix. No database change, no migration — install over 2.7.0 as usual.

## What was wrong
- After a print, the app showed **"Print job sent successfully"** even when **nothing came out of the printer**.
- Quick Sale / Invoice PDFs with a note: the **NOTE** moved to the next page and the **totals jumped over a whole page to a third page**.

## What changed
**Printing (`main.cjs`, `shared/printPdf.js`)**
- The app now starts the print helper (`PDFtoPrinter.exe`) **directly** instead of through a generated `printTmp.bat` written inside the app folder.
- **Real errors before sending.** The helper answers "OK" even for a printer that does not exist or a PDF that is missing (checked on the real program), so the app checks these itself first:
  - a chosen printer must be installed on the PC (letter case ignored) → otherwise *Printer "X" was not found on this computer*;
  - the PDF file must exist; the helper must exist; a 60-second time limit; short readable messages instead of the full command line.
  - If Windows' printer list is unavailable the check is skipped, so printing is never blocked only because of that.
- Every print job uses its own temporary folder, removed afterwards.
- The print dialog closes at once and a toast shows *Printing to …* and then the result.
- **Still true:** "sent" means *handed to the Windows print queue*. A job that reaches the queue and then stalls (printer off, paper jam, wrong driver) cannot be detected by the app — check the Windows queue.

**PDF layouts (invoice, quick sale, order, price list, ledger — A4 and A5)**
- Note and totals are kept together; if they do not fit at the bottom they move **as one block** to the next page (no orphan "NOTE:", no empty page).
- Order PDF: **Total Items** and **Advance** always stay on the same page (the room check and the placement now use the same numbers).
- Long customer / party names and addresses wrap or are clipped to the column on A5 instead of running into the next column.

## Checks
- Unit tests 159 / 159 (new: printer-check, handler and layout tests; each was broken on purpose once to prove it fails). Lint: 0 errors.
- A sweep of 6 132 generated PDFs (1–60 items, notes of 0–20 lines, 0–9 payments, charges on/off, long names; A5 and A4) found no blank page, nothing below the margin or off the side, and note / totals / advance always together.
- **Still needs the owner:** a real test print on the Brother (A5 and A4) from the installed 2.7.1.

## Not changed
- Paper size is still chosen in the dialog and loaded in the tray (backlog N4 / CHG-023: send the paper size to the driver).
