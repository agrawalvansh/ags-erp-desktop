// src/utils/formatMoney.js
// Money is shown in whole rupees everywhere (no decimal places), Indian digit grouping.
// Quantities are NOT money and keep their own formatting (up to 3 decimals).

/** 1234567.4 -> "12,34,567" ; null/NaN -> "0" */
export const formatWhole = (value) => Math.round(Number(value) || 0).toLocaleString('en-IN');

/** "₹12,34,567" */
export const formatRupees = (value) => {
  const n = Math.round(Number(value) || 0);
  return `${n < 0 ? '-' : ''}₹${Math.abs(n).toLocaleString('en-IN')}`;
};

/**
 * A RATE / price shown exactly (CHG-027): whole numbers plain, otherwise at least 2 decimals — never rounded.
 * 4.5 -> "4.50" · 12 -> "12" · 1234.25 -> "1,234.25" · 100000 -> "1,00,000" · null/NaN -> "0"
 * (Amounts owed / paid keep using formatWhole / formatRupees.)
 */
export const formatRate = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? n.toLocaleString('en-IN') : n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
};

/** "₹4.50" / "₹12" */
export const formatRateRupees = (value) => {
  const n = Number(value);
  return `${n < 0 ? '-' : ''}₹${formatRate(Math.abs(n))}`;
};

/**
 * An EXACT amount with Indian digit grouping: decimals are kept (up to 3) and trailing zeros dropped.
 * Used where a figure must not be rounded, e.g. the invoice subtotal (line amounts keep their decimals so a
 * manual check of the total matches):  1050000 -> "10,50,000" · 412.5 -> "412.5" · 1234.125 -> "1,234.125" · -0.5 -> "-0.5"
 */
export const formatExact = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n === 0) return '0'; // also turns -0 into 0
  return n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 3 });
};

/**
 * A number as the text a person would TYPE it, for filling an input box (e.g. when a line is loaded back for editing):
 * the lines are kept as fixed 3-decimal text ("1.000", "2.500") for exact maths, but the box should show 1 and 2.5.
 * "1.000" -> "1" · "2.500" -> "2.5" · "0.125" -> "0.125" · "" / "abc" / null -> ""
 */
export const plainNumberText = (value) => {
  const n = parseFloat(value);
  return Number.isFinite(n) ? String(n) : '';
};
