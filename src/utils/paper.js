// src/utils/paper.js
// Paper size of printed documents. The shop's printer (Brother DCP-B7620DW) has ONE tray, so one paper size is
// loaded at a time: A5 most of the time, A4 now and then. Every PDF is therefore built for ONE of two sizes, chosen in
// the PRINT DIALOG (Paper size: A5 | A4; A5 every time the dialog opens):
// Each PDF generator keeps its own hard-coded layout profile for 'A4' and for 'A5' (margins, font sizes, column
// widths); this file only says which of the two to use.

export const DEFAULT_PAPER = 'A5';

/** Anything that is not exactly 'A4' (undefined, 'a5', typos) is the default paper, A5. */
export const normalizePaper = (paper) => (paper === 'A4' ? 'A4' : DEFAULT_PAPER);
