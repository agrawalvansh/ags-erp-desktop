# Network calls, retries and the outbox

Contents: current calls · rules · outbox shape · WhatsApp send · not verified

Sources: Electron security checklist (paraphrased); the outbox pattern and retry numbers are judgement (no page read prescribed them).

## Current calls
One: Marathi transliteration, `fetch` to a Google input-tools URL with an abort-signal timeout in `main.cjs`, retried by the hourly scheduler for products still missing a name. A failure just means "try again later": this is the model for every new call.

## Rules
1. Timeout on every request (the existing code uses an abort controller); retries capped (for example 3) with growing delay; give up quietly and show a short "could not reach the service" message where the user asked for it.
2. Never retry non-idempotent work blindly. Give each outgoing action an idempotency key so a retry cannot duplicate it.
3. Keep calls out of transactions and out of the renderer; the renderer asks main through a channel.
4. Validate what comes back (shape, length) before storing it.
5. The destination host is a constant in one place; user text goes in the query only after encoding (`encodeURIComponent`, as today).

## Outbox shape (judgement; build only when a feature needs a guaranteed send)
A table with id, type, payload (small JSON), status (`pending | sent | failed`), attempts, next_try_at, idempotency key. A scheduler job drains `pending` rows whose time has come, with the timeout and cap above. Today nothing needs it: do not build it speculatively (`ags-code-craft` rule 7).

## WhatsApp send (planned, E7)
Per `docs/whatsapp-send-implementation.md`: no API; the app puts the PDF on the clipboard and opens the chat. So the integration is two boundary functions (`copyFileToClipboard`, `openChat`), no network call from the app, no outbox. Build the boundary functions behind the shared print dialog once; tests replace them. Phone numbers are validated and normalised in one helper.

## Not verified
Clipboard file support across Windows versions and WhatsApp Desktop paste behaviour: test on the shop's machine before promising it.
