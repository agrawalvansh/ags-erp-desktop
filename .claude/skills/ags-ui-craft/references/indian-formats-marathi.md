# Indian formats and Marathi text

Contents: numbers · dates · Marathi · checks

Sources: MDN `Intl.NumberFormat` (full text; shows `en-IN` grouping as 1,23,456.789). Crore grouping (1,23,45,678) is an inference from that pattern. Everything else is judgement and must be verified on the real screen and PDF.

- Amounts: `en-IN` grouping (lakh and crore), right-aligned, `tabular-nums`. The helpers live in `src/utils/formatMoney.js` (`formatWhole`, `formatRupees`, `formatRate`, `formatRateRupees`, `formatExact`); rates and exact amounts keep decimals by design, and legacy supplier rows with paise must not be rounded for display. No ad hoc `toLocaleString` calls outside those helpers.
- Dates: one format and one input component (`DateInput`); never parse a typed date by guess.
- Marathi: product names carry Marathi transliteration; every screen that shows a name and every PDF must render it. The PDFs embed `NotoSansDevanagari` (registered in the jsPDF code), so Devanagari PDF text is already covered; check the screen font stack, that line height does not clip it, and that long mixed Latin/Devanagari names wrap.
- Treat long names, Marathi text and large amounts as normal data in every demo and every test, not edge cases.
- Not verified: the packaged build's screen fonts on the shop machine. Test one printed PDF with Marathi text.
