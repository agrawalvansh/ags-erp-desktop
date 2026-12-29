---
name: ags-ui-craft
description: UI/UX rules for AGS ERP, a dense offline desktop app used at a shop counter - remove generic "AI-looking" styling, build the small demo for owner approval, review look changes with a pass/fail checklist, and apply deeper rules for tables, forms, dialogs, React state and Indian/Marathi formats. Use whenever a change has a screen, a demo, a print/PDF look, or a look proposal.
argument-hint: "<change folder> [mode: demo | review]"
---

# UI craft (used by the architect hat for demos and by the reviewer for look review)

The owner wants a clean, custom, sleek, professional desktop UI, not generic AI output, and **approves every look before it is built**. Colours live in ONE file as Tailwind 4 `@theme` variables (`src/styles/tokens.css`, so utility classes derive from them; the JSX holds roughly 1,800 hex literals today, per review-3-dev; until the first UI slice creates it, use the values in `docs/design.md`). The **Jama | Maal side-by-side tables are frozen**. Marathi text, rupee amounts in Indian grouping and long names are normal data, not edge cases.

## Likely "AI slop" tells in this app (confirm each against the real screen before proposing a fix)
135-degree gradient buttons with a large shadow; `active:scale-95` on everything; translucent blur ("glass") dialog overlays; 10-11px uppercase labels; `rounded-xl/2xl` on everything; generic emerald/amber/rose palette classes; one-line "No X found." empty states; spinner-only loading; duplicated hand-rolled modals; hard-coded hex colours instead of tokens; low-contrast grey text.

## Two project-level steps, done ONCE per area (the first change that touches it), then reused
1. **Contract**: `.claude/design/PRODUCT.md` (who uses it, what they do, tone: calm, fast, trustworthy) and `DESIGN.md` (type scale, palette roles, spacing, radius, shadows, icon set, density, motion, state patterns). If they do not exist yet, **writing them from the owner's inputs and `docs/design.md` is the first slice of the first UI change** - the demo can start from `docs/design.md` meanwhile. The owner's own UI/UX research feeds them.
2. **Evidence**: screenshots of the real screen in every state (populated, empty, error, loading, long text, many rows) at 1440 / 1280 / 1024 px window widths; the detector `npx impeccable detect src/` only if installed (pinned version, package read first; optional).

## The checklist applied to every screen a change touches (pass / fail, not a score)
- [ ] **Delete first**: no glows, gradients, redundant labels, empty wrappers, decorative badges, nested cards; native-style controls where a custom one is worse; one icon set (lucide), no emoji as icons.
- [ ] **Fit and copy**: every element helps a decision; one term per concept (Estimate/Invoice, Maal/Jama: To-Do G-11); error text names the cause and one action; one toast convention (G-09).
- [ ] **Structure**: strip colour and shadows - does it still read? One primary action per view; one way to group things per section.
- [ ] **Type**: one chosen family (Inter is fine if chosen on purpose); at most 5 text styles per screen; scale sizes only; UI text >= 12px, body >= 14px; three text levels; `tabular-nums` and right alignment for money and quantities.
- [ ] **Colour**: tokens only; one accent (brand blue); tinted neutrals; semantic colours only for meaning; AA contrast (4.5:1 text, 3:1 large text and controls), fixed by lightness; no gradient buttons, gradient text, glows.
- [ ] **Space and shape**: 4/8 px scale; related things closer than unrelated; one radius family; shadows only for elevation (menus, dialogs); a solid dialog overlay.
- [ ] **Motion**: only to explain a change, 150-200 ms, no bounce, reduced motion honoured.
- [ ] **States and accessibility**: empty = what + one action; skeleton rows where the shape is known; error = a sentence + retry; pending blocks a double submit; guard messages explain why; visible focus; full keyboard path; Esc closes dialogs; roles/labels; `npm run lint:a11y` clean; minimum click target 32 px; long names and big amounts fit.
- [ ] **Task speed (the shop counter)**: name the top 3 tasks on this screen (for example "make an invoice", "record a payment"); the keyboard-only path exists; count keystrokes / clicks before and after; error prevention = confirm only money-destructive actions.
- [ ] **Print / PDF** (invoices, ledgers, order sheets) is the brand surface: if the change touches data on a PDF, the PDF look is part of the demo and the review.
Skipped on purpose (marketing / mobile only): Awwwards-style scoring, hero kickers, glass and scroll effects, 44 px touch targets, phone breakpoints.

## Mode demo (architect): the small demo the owner reviews at G2
- Make `demo/index.html` (static, no build step, no network) with the app's real colours/fonts and **real-looking data** (rupee amounts in Indian grouping, long names, Marathi text where the screen has it). Two options when the choice is real, labelled A and B, each with **one business-language "why" and one "what you lose"** (not design jargon). Show every important state, not only the happy path.
- The demo is **illustrative**: it is a second implementation and will not match real components pixel for pixel (focus, density, scroll). Say so in `demo/NOTES.md`; where cheap, build it from the real tokens, or screenshot the real app with the CSS overridden. G3 (the real build) is where the exact look is judged.
- Open it in the browser pane (`file://`) or screenshot at 1440 / 1280 / 1024 and attach the images. Never modify real app files for a demo. Nothing visual is built before G2 approval is logged. The owner may bring their own research: record it in `decisions.md` and revise.

## Mode review (reviewer): look review
Per changed screen: the approved demo vs the real result (screenshots), the checklist above (each box pass/fail with evidence), the frozen layout untouched, tokens used (no raw hex outside the tokens file), states present, a11y lint clean, no look change mixed into a refactor commit. The reviewer reports pass/fail items; **the owner's verdict at G3/G4 decides**, not a numeric score.

## Deeper rules (read the file when the screen has that part)
- `references/tables-and-grids.md` - list pages, columns, row actions, keyboard in grids, the headless-table decision.
- `references/forms-and-keyboard.md` - fields, money and quantity inputs, errors, Enter/Esc behaviour.
- `references/dialogs-and-focus.md` - modal rules, destructive confirmations, the shared modal primitive.
- `references/react-state.md` - derive instead of sync, minimal state, effects only for outside systems.
- `references/indian-formats-marathi.md` - rupee grouping, dates, Marathi text.

**Minimal-UI rule:** a screen is built from the shared components in `src/components/` and the shared list/form pieces; a new `Customer*`/`Supplier*` twin, a fifth add-item form or another hand-rolled modal fails the checklist (`ags-code-craft`). Printing, PDF and notification details: `ags-integration-craft`.
