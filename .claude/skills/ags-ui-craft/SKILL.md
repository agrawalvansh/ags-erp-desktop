---
name: ags-ui-craft
description: UI/UX craft rules for AGS ERP (a dense, offline desktop app): how to turn generic "AI-looking" screens into a clean, custom, professional UI, how to build the small demo for owner approval, and the checklist the reviewer uses for look changes. Use whenever a change has a screen, a demo, or a look proposal.
argument-hint: "<change folder> [mode: demo | review]"
---

# UI craft (used by the architect hat for demos and by the reviewer for look review)

The owner wants a clean, custom, sleek, professional desktop UI - not generic AI output - and **approves every look before it is built**. Colours live in ONE file (`src/styles/tokens.css`, created in the UI foundation change; until then use the values in `docs/design.md`). The **Jama | Maal side-by-side tables are frozen**.

## Likely "AI slop" tells in this app (confirm each against the real screen before proposing a fix)
135-degree gradient buttons with a large shadow; `active:scale-95` on everything; translucent blur ("glass") dialog overlays; 10-11px uppercase labels; `rounded-xl/2xl` on everything; generic emerald/amber/rose palette classes; one-line "No X found." empty states; spinner-only loading; duplicated hand-rolled modals; hard-coded hex colours instead of tokens; low-contrast grey text.

## The passes (one per commit in the build; each has an exit check)
1. **Contract first**: `.claude/design/PRODUCT.md` (who uses it, what they do, tone: calm, fast, trustworthy) and `DESIGN.md` (type scale, palette roles, spacing, radius, shadows, icon set, density, motion, state patterns). No look work without them, and the owner's own UI/UX research feeds them.
2. **Evidence**: screenshots of the real screen in every state (populated, empty, error, loading, long text, many rows) at 1440 / 1280 / 1024 px window widths; the detector `npx impeccable detect src/` when installed (pinned version; read its package first); the findings list with severity.
3. **Delete first**: remove glows, gradients, redundant labels, empty wrappers, decorative badges, nested cards; native-style controls where the custom one is worse; one icon set (lucide), no emoji as icons.
4. **Fit and copy**: every element helps a decision or goes; one term per concept (Estimate/Invoice, Maal/Jama: To-Do G-11); error text names the cause and one action; one toast convention (G-09).
5. **Structure**: decoration-off test (strip colour and shadows: does it still read?); one primary action per view; one way to group things per section.
6. **Typography**: one chosen family (Inter is fine if chosen on purpose and loaded); at most 5 text styles per screen; sizes from a scale only; UI text >= 12px, body >= 14px; line height 1.4-1.5; three text levels (primary / muted / faint); `tabular-nums` and right alignment for money and quantities.
7. **Colour**: tokens only; one accent (the brand blue); neutrals tinted toward the brand; semantic colours (success / warning / danger / info) only for meaning; AA contrast (4.5:1 text, 3:1 large text and controls), fixed by lightness; no gradient buttons, gradient text or glows.
8. **Spacing and shape**: a 4/8 px scale; related things closer than unrelated ones; one radius family; shadows only for elevation (menus, dialogs); a solid dialog overlay.
9. **Motion**: only to explain a change, 150-200 ms, no bounce, honour reduced motion.
10. **States and accessibility**: empty = what + one action; loading = skeleton rows where the shape is known; error = a sentence + retry; pending state blocks a double submit; guard messages explain why; visible focus, full keyboard path, Esc closes, dialogs have roles/labels; `npm run lint:a11y` clean; minimum click target 32 px; long names and big rupee amounts fit.
11. **Verify**: detector + screenshots + the e2e/window tests; the reviewer's look review below.
Skipped on purpose (marketing / mobile only): Awwwards-style scoring, hero kickers, glass and scroll effects, 44 px touch targets, phone breakpoints.

## Mode demo (architect): the small demo the owner reviews at G2
- Build `demo/index.html` (static, no build step, no network) using the app's real colours/fonts, **real-looking data shapes** (rupee amounts in Indian grouping, long names, Marathi text where the screen has it). Two options when the choice is real; label them A and B, with 3 lines on why each.
- Show every important state (empty, loading, error, many rows, long text), not only the happy path.
- Open it in the browser pane (`file://` path) or screenshot it at 1440 / 1280 / 1024 and attach the images. Never modify real app files for a demo.
- Put in `demo/NOTES.md`: what changes vs today, what stays, what the owner must decide. The owner may bring their own research: record it in `decisions.md` and revise.
- Nothing visual is built before gate G2 approval is logged.

## Mode review (reviewer): look checklist
For every changed screen: the approved demo vs the real result (screenshots), the passes above, the frozen layout untouched, tokens used (no raw hex outside the tokens file), states present, a11y lint clean, no look change mixed into a refactor commit, and a screenshot-only judgement ("could this be any app?") with a 0-10 score; below 8 or any P0/P1 finding = `conditional`.
