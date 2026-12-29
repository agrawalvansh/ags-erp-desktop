---
name: ags-integration-craft
description: Rules for everything where AGS ERP touches the outside world - the offline-first network calls (Marathi transliteration, future WhatsApp send), PDF generation and printing, native notifications, opening links and files, the scheduler, and the Electron window and security settings. Use in design, build and review for any change that prints, saves a PDF, sends or fetches something, shows a notification, opens an external link, or adds a background job.
---

# Integration craft: the app must work with the network down

The app is offline-first: core features need no internet. Outside contact today: Marathi transliteration (one `fetch` with a timeout in `main.cjs`), PDFs built in the renderer with jsPDF and printed through `PDFtoPrinter.exe`, native notifications from the hourly scheduler. Planned: "Send on WhatsApp" (`docs/whatsapp-send-implementation.md`, clipboard + opening a chat; no API, no keys). Keep every such edge small, explicit and replaceable in tests.

## Rules that must survive (read first)
1. **The network is optional.** Every feature works fully without it; a network feature degrades to "not available now", never to an error that blocks money work. Why: it is a shop counter; connectivity comes and goes.
2. **Never do slow or external work inside a DB transaction or on the main process's hot path.** Fetch first, write after; PDF rendering and HTTP must not freeze the window. Why: a held transaction blocks every other write; a blocked main process freezes the app.
3. **Every outside call has a timeout, a capped retry with back-off, and a safe failure.** Anything that must eventually succeed (a send, a sync) goes through a small outbox record (status, attempts) rather than a loop in memory. (Outbox is judgement; no source read prescribes it.)
4. **One boundary function per outside system** (`transliterate(word)`, `savePdf(...)`, `showNotification(...)`). Tests replace that function; nothing else in the code talks to the outside. Why: it is what makes the rest testable offline.
5. **Fixed destinations only.** Open links and files with `shell.openExternal` only for URLs the code builds from a fixed pattern plus validated data; deny navigation and new windows from the renderer; no remote content in the app window. Why: Electron's security checklist; a bad link must never run something. **Not true today** (checked 2026-12-29): `main.cjs` has no `will-navigate` or `setWindowOpenHandler` handler and `index.html` has no Content-Security-Policy; exposure is low (no remote content, no links) and a hardening change is queued in the tracker.
6. **Personal data leaves the machine only when the owner clicks a send action.** No background upload, no analytics, no customer data in a URL query that is logged or cached. A WhatsApp chat URL carries a phone number: build it only from the stored mobile number on an explicit click.
7. **Background jobs follow the scheduler pattern** (`app_state` markers, run on day rollover, hourly tick) - no new timers. A job is idempotent: running it twice makes no duplicate (the `reminder_key` UNIQUE idea).
8. **Notifications carry only local text**, never remote content, and degrade when `Notification.isSupported()` is false.

## Checklist for the reviewer (pass or fail with evidence)
- [ ] App still fully usable with the network disabled (tested or reasoned, stated which)
- [ ] The outside call sits behind one boundary function, with timeout and safe failure, and the test replaces it
- [ ] No fetch, file write, PDF or print call inside `db.transaction`
- [ ] Link/file opening uses a fixed pattern; no renderer-supplied URL reaches `openExternal`
- [ ] Nothing about customers is sent anywhere without an owner click
- [ ] New background work is a scheduler job with a marker and is idempotent
- [ ] PDF/print: output verified for the paper sizes used; text fits long names, Marathi, large amounts; a new print path (Electron `printToPDF`/`print`) is not introduced without the owner's approval

## References
- `references/pdf-print-notifications.md` - read when a change prints, saves a PDF or shows a notification.
- `references/network-and-outbox.md` - read when adding any outside call, a retry, or the WhatsApp send.

Sources and how far each was verified: `docs/harness/research.md`. "(judgement)" marks project choices and statements the pages did not make.
