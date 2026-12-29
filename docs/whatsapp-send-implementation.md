# Send on WhatsApp — implementation plan

> **Status: planned and scheduled (2026-12-28), not implemented.** Written as a hand-over spec: whoever picks this up can build it without the chat that produced it.
> **Schedule (owner decision 2026-12-28, updated with the harness plan):** it is part of **tracker epic E7 (cluster C3 Sales documents)**, built right **after the Invoice work** and shipped in **2.10.0**. It runs through the harness like every change: acceptance criteria, small demo of the new button approved by the owner before it is built, tests first.
> The new option lives in the **shared print dialog**
> (`PrinterSelectionModal` + `usePdfActions`), so it is one change that reaches every page that prints; each page only adds one line
> (the recipient). Build it **after** the Invoice / Quick Sale UI polish is merged — the Invoice and Quick Sale pages are touched by both.

## 1. Goal and decision

Today the owner saves the invoice PDF and then sends it to the customer by hand in WhatsApp. Goal: **one button** that gets the PDF
in front of the customer's chat in as few steps as possible, **from the owner's own WhatsApp account**, with the app staying
offline-first (no server, no API keys).

**What is not possible** (checked; do not spend time re-trying it): sending a *file* with **zero** clicks from a personal WhatsApp account.
`wa.me/<number>?text=…` and `whatsapp://send?phone=…&text=…` can open a chat with a typed **text** only — they cannot attach a file, and the
person still presses Send. WhatsApp Desktop / Web expose no API for another program to attach and send. The remaining zero-click routes were
rejected: the official **WhatsApp Business Cloud API** (sends from a business number, needs Meta verification, templates, per-conversation
fees, an access token inside the app and internet — against the app's "100 % local" rule), unofficial libraries (**whatsapp-web.js / Baileys**:
against WhatsApp's terms, the shop's number can be banned), and keystroke automation (fragile, steals focus).

**Chosen: "Option A" — one click in the app + `Ctrl+V` + `Enter` in WhatsApp.**
The app builds the PDF, puts the **file on the Windows clipboard**, and opens the customer's chat (WhatsApp Desktop if installed, otherwise
WhatsApp Web) with a ready text line. Pasting a PDF into a WhatsApp chat shows a preview with a caption box; `Enter` sends it.

## 2. User experience — one new option in the existing print dialog

Every printable page already opens the same dialog (`src/components/PrinterSelectionModal.jsx`, driven by `src/hooks/usePdfActions.jsx`):
paper size (A5 / A4), printer, **Print**, **Save as PDF**, Cancel. The WhatsApp option is added **there**, so the owner chooses the paper first and sends exactly the PDF
that would have been printed.

```
  Print Invoice  E-415
  Paper size      [ A5 | A4 ]
  Select printer  [ Default printer ▾ ]
  [ Print ]  [ Save as PDF ]
  ───────────── or ─────────────
  [ 🟢 Send on WhatsApp ]   to 98765 43210 (Nere Tai)
  Cancel
```

* **Pages that get it** (the recipient's mobile is already in each page's state): **Invoice** (customer), **Quick Sale** (`customer_mobile`),
  **Customer Order** (customer), **Supplier Order** (supplier), **Customer ledger** (`BuyerAccountDetail`), **Supplier ledger** (`SupplierAccountDetail`).
  **Price List** has no recipient: the option is simply not shown there.
* **Enabled when** the page passed a recipient and `normalizeWhatsappPhone` accepts the number (§4). Otherwise it is **disabled with the reason** under the button
  ("No mobile number on this customer" / "Mobile number looks incomplete: 12345") — never hidden, so the owner learns why. The number shown next to the button is the
  normalised one the chat will open with, so a wrong number is seen *before* sending.
* **Click →** the dialog closes and a toast says: *"PDF copied. In WhatsApp press **Ctrl+V**, then **Enter** to send."* It stays ~8 s and has a **Show PDF** button
  (reveals the file in Explorer — the existing `print:showInFolder` helper) as a fallback: drag the file into the chat.
* **Text prefilled in the chat** (readable before the PDF is opened) — one line built by the page from public data only, e.g.
  `Estimate E-415 – ₹4,200 – Amit General Store`, `Order O-C-12 – Amit General Store`, `Account statement – Amit General Store`. **Never** a private note, cost price or payment status.
* **Failures are said plainly** (same style as `pdfActions.js`; "copied" only when the main process confirmed it): *"Could not copy the PDF"*, *"WhatsApp could not be opened"*.
  A WhatsApp that is not installed is **not** an error — it falls back to WhatsApp Web (§7).
* Country code **+91** is the default for 10-digit numbers (owner decision). No setting in v1.

## 3. Flow (what happens on the click)

1. **Renderer** — the page calls `pdf.openPdf(generate, { whatsapp: { phone, text } })` (the existing `meta` argument; `usePdfActions` already keeps it next to the PDF
   in `pending`). When the owner clicks **Send on WhatsApp**, the hook's new `sendWhatsapp()` calls `sendViaWhatsApp(invoke, { pdfBase64, fileName, phone, text })`
   with the **currently selected paper's** PDF (new function in `src/utils/pdfActions.js`, mirroring `saveAsPdf`; takes `invoke`, never throws, returns
   `{ status: 'ready' | 'error', mode, filePath, message }`). Like `savePdf`, the dialog closes only on success; on error it stays open and shows the toast.
2. **IPC** `whatsapp:send` (new channel in `main.cjs`, next to `print:savePdf`; add it to `ALLOWED_CHANNELS` in `preload.js`; follow the `add-ipc-handler` skill).
3. **Main process**, in this order — stop and return `{ error }` at the first failure:
   1. validate input (size ≤ 15 MB, `phone` passes `normalizeWhatsappPhone`, file name sanitised);
   2. write the PDF to a **temp file** (§5);
   3. **copy the file to the clipboard** (§6);
   4. decide **Desktop vs Web** (§7) and open the chat with `shell.openExternal(url)`;
   5. return `{ success: true, mode: 'desktop' | 'web', filePath }`.
4. **Renderer** shows the toast of §2.

*Order matters:* the clipboard is filled **before** the chat opens, so the file is ready when the user gets to WhatsApp.

## 4. Phone number rules — `shared/whatsapp.js` (pure, unit-tested)

Customer mobiles are stored as typed (e.g. `9021372302`, `+91 90213 72302`, `090213-72302`). WhatsApp needs digits only **with** country code.

`normalizeWhatsappPhone(raw, defaultCountryCode = '91')` → `'919021372302'` or `null`:

| Input | Result |
|---|---|
| `9021372302` | `919021372302` (10 digits → add the default code) |
| `+91 90213 72302`, `91-9021372302`, `0091 9021372302` | `919021372302` |
| `090213 72302` (leading 0) | `919021372302` (strip leading zeros, then 10 digits) |
| `+1 415 555 0100` (explicit other country) | `14155550100` (starts with `+` or `00` → keep as typed) |
| `12345`, `` , `abc`, more than 15 digits | `null` |

The same file holds `buildWhatsappUrls(phone, text)` → `{ desktop: 'whatsapp://send?phone=…&text=…', web: 'https://web.whatsapp.com/send?phone=…&text=…' }`
(text through `encodeURIComponent`) and `safeFileName(name)` (strip `<>:"/\|?*`, control chars, trailing dots / spaces, cap length).
The prefilled text itself is built by each page (it knows its document number and total). Plain CommonJS so `main.cjs` and the tests can both `require` it
(`package.json` `build.files` already keeps `shared/**/*`).

## 5. "Do we save the file anywhere?" — yes, a temporary one, never in the data folder

The clipboard can only carry a **real file on disk**, so the PDF is written once:

* **Where:** `path.join(app.getPath('temp'), 'ags-erp-whatsapp', <fileName>.pdf>)` — the OS temp folder, **not** `%APPDATA%\ags-erp` (that holds `erp.db`
  and backups; customer PDFs do not belong there) and **not** a visible folder the owner has to tidy.
* **Name:** `Estimate E-415 - Nere Tai.pdf` style (document kind + number + customer, through `safeFileName`) — it is the name the customer sees in WhatsApp.
* **Cleanup:** the folder is emptied of files older than 24 h at every send and at app start; the files of the current send stay until then, so the
  paste works even if the owner goes to WhatsApp a minute later. (WhatsApp copies the file at paste time, so deleting later is safe.)
* **Permanent copy:** none. The owner already has **Save as PDF** for that. (If a permanent copy is ever wanted, reuse `print:savePdf`'s Downloads folder — separate decision.)

## 6. Putting the file on the clipboard (Windows)

Electron's `clipboard` cannot hold a *file list*. Use PowerShell, from the main process, **without a shell and without putting the path in the command text**:

```js
execFile('powershell.exe',
  ['-NoProfile', '-NonInteractive', '-Command', 'Set-Clipboard -LiteralPath $env:AGS_WA_FILE'],
  { env: { ...process.env, AGS_WA_FILE: filePath }, windowsHide: true, timeout: 10000 }, cb);
```

(The path travels in an environment variable → no quoting problems and no command injection through a customer name.) Non-Windows: return
`{ error: 'Send on WhatsApp is only available on Windows' }` — `build:mac` exists, a macOS version would use `osascript` and is out of scope.
Inject `execFile` / `shell` / `fs` into the handler's inner function (`deps = {…}`) so the integration test can stub them.

## 7. Desktop or Web — the app decides, not `wa.me`

`https://wa.me/…` is **not** used: it opens a browser page that *then* tries the desktop app and may need an extra click ("Open WhatsApp?" / "Continue to chat").

1. **Detect the desktop app:** `execFile('reg', ['query', 'HKCR\\whatsapp', '/ve'])` — exit code 0 means a `whatsapp:` link handler is registered
   (both the Microsoft-Store and the installer version register it). Cache the answer for the session.
2. **Installed →** `shell.openExternal('whatsapp://send?phone=…&text=…')` (straight into the chat, no browser page).
3. **Not installed, or step 2 throws →** `shell.openExternal('https://web.whatsapp.com/send?phone=…&text=…')` in the default browser
   (first time: scan the QR code; the browser stays logged in afterwards).
4. The renderer **never** supplies a URL. Main builds both URLs from the validated phone and the text, and opens only those two forms.

## 8. Security and privacy

* New channel is allow-listed in `preload.js`; the handler is wrapped like the others and returns `{ error }`, never throws across IPC.
* Input is validated in the main process (size, phone, file name); the file name goes through `safeFileName` and `path.basename`.
* The customer's number only ever appears in a URL opened **locally** by the OS; nothing is sent to any server of ours. No logging of the number or the file contents.
* Temp files hold customer data → short life (§5).
* Never include private notes, cost price or payment status in the prefilled text.

## 9. Files to touch

| File | Change |
|---|---|
| `shared/whatsapp.js` (new) | `normalizeWhatsappPhone`, `buildWhatsappUrls`, `safeFileName` |
| `main.cjs` | `whatsapp:send` handler + temp-folder cleanup at start (next to `print:savePdf`); inner function with injectable `deps` |
| `preload.js` | add `'whatsapp:send'` to `ALLOWED_CHANNELS` |
| `src/utils/pdfActions.js` | `sendViaWhatsApp(invoke, …)` |
| `src/hooks/usePdfActions.jsx` | `sendWhatsapp()`; expose `onWhatsapp` and `whatsapp` (`{ number, error }` from the page's `meta.whatsapp`) in `modalProps` |
| `src/components/PrinterSelectionModal.jsx` | the "or — Send on WhatsApp" row (optional props `onWhatsapp`, `whatsapp`; renders nothing when `onWhatsapp` is absent, so Price List is unchanged) |
| `Invoice.jsx`, `CreateQuickSales.jsx`, `AddCustomerOrder.jsx`, `AddSupplierOrder.jsx`, `BuyerAccountDetail.jsx`, `SupplierAccountDetail.jsx` | pass `{ whatsapp: { phone, text } }` as the second argument of `pdf.openPdf(...)` (one line each) |
| `package.json` | `test:integration:whatsapp` script for the Electron-run suite |

## 10. Tests (a feature ships with a test; break each rule once on purpose to prove the test fails)

* **Unit** `tests/unit/whatsapp.test.js`: every row of the §4 table; URL building (encoding of `₹`, `&`, `#`, newline in the text); `safeFileName` (`Nere Tai`, `A/B:C`, trailing dot, empty, very long); source guards — the renderer
  passes **no** URL, `whatsapp:send` is in `ALLOWED_CHANNELS`, and **each of the six pages** passes a `whatsapp` recipient to `openPdf` while `PriceList.jsx` does not.
* **Hook / dialog** (unit, with a fake `invoke`): the option is disabled with the right reason for "no number" / "incomplete number"; on success the dialog closes and the message says "copied"; on error it stays open.
* **Integration** (Electron, stubbed deps): handler order (file written → clipboard → open), `reg` exit 0 → `whatsapp://…`, exit 1 → `https://web.whatsapp.com/…`, `openExternal` throwing on the desktop URL → falls back to web, invalid phone → `{ error }` and **no** file written, clipboard failure → `{ error }` and **nothing opened**, cleanup removes only files older than 24 h inside `ags-erp-whatsapp`.
* **Window suite** (real pages, real preload, stubbed handler): on Invoice and one ledger page the dialog shows the option with the normalised number; without a mobile it is disabled with the reason; the stub receives the right phone, a `.pdf` file name and the PDF of the **chosen paper**.
* **Manual** (needs the real PC — cannot be automated): send to the owner's own number once with WhatsApp Desktop installed and once on a PC without it (Web); paste; check file name, preview and prefilled text, for one document of each kind. Add as numbered checks in `docs/testing.md`.

## 11. Docs to update when built

`docs/features.md` (new row), `docs/USER_GUIDE.md` (how to send; "press Ctrl+V then Enter"), `docs/testing.md`, the release notes of the version it ships in, `.claude/CLAUDE.md` (new channel + `shared/whatsapp.js`), and remove this file's "planned" banner.

## 12. Decisions

Decided by the owner: **default country code +91**; **Quick Sale, all orders (customer + supplier) and both account ledgers are included**; the option sits **inside the print dialog**.
Still open: **which release** (2.8.0 is feature-complete and in testing — probably 2.9.0), and the **wording / language** of the prefilled line (English assumed).
