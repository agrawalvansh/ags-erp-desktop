// src/utils/rateInput.js
// What may be typed into a RATE box (CHG-027): digits and at most ONE decimal point with at most 2 decimals.
// Empty is allowed (the screen decides whether a rate is required). Pure logic, unit-tested.

export const RATE_MAX_DECIMALS = 2;
const RATE_TEXT = /^\d*(\.\d{0,2})?$/;

/** true when `text` is an acceptable (possibly unfinished, like "4.") rate text */
export const isAllowedRateText = (text) => typeof text === 'string' && RATE_TEXT.test(text);

/**
 * Text to keep after a change: the new text when it is allowed, otherwise the previous text.
 * "4.5" ok · "4.555" -> previous · "-3" -> previous · "1e5" -> previous · "4." ok (unfinished)
 */
export const nextRateText = (previous, next) => (isAllowedRateText(next) ? next : previous);
