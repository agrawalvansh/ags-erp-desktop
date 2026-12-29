# Indian formats and Marathi text

Contents: numbers · dates · Marathi · checks

Sources: MDN `Intl.NumberFormat` (full text; shows `en-IN` grouping as 1,23,456.789). Crore grouping (1,23,45,678) is an inference from that pattern. Everything else is judgement and must be verified on the real screen and PDF.

- Amounts: `Intl.NumberFormat('en-IN')`, grouping in lakh and crore, 0 fraction digits for whole-rupee money, right-aligned, `tabular-nums`. One helper (`formatMoney`); no ad hoc `toLocaleString` calls.
- Dates: one format and one input component (`DateInput`); never parse a typed date by guess.
- Marathi: product names carry Marathi transliteration; every screen that shows a name and every PDF must render it. Check the font stack covers Devanagari, line height does not clip it, and that long mixed Latin/Devanagari names wrap.
- Treat long names, Marathi text and large amounts as normal data in every demo and every test, not edge cases.
- Not verified: the packaged build's fonts on the shop machine, and PDF font embedding for Devanagari. Test the printed PDF.
