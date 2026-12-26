// shared/customerDetails.js
// The optional customer name / mobile / address of a Quick Sale (2.8.0, DB migration v7).
// The BACKEND decides what is stored: values are trimmed, collapsed to plain text and cut to the limits below. The screen uses
// the same limits as `maxLength`, so a normal user never hits them. No format check on the mobile (the Invoice has none either).
const LIMITS = { name: 100, mobile: 20, address: 300 };

/** Trim, drop control characters, collapse blanks; non-strings are treated as empty. */
function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  const text = value.replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim();
  // cut by CODE POINTS, never inside a surrogate pair (an emoji is kept whole or dropped whole)
  return (text.length <= max ? text : Array.from(text).slice(0, max).join('')).trim();
}

/**
 * { customer_name, customer_mobile, customer_address } from a request.
 * keepMissing = true (update): a field that was NOT sent is returned as null, so the SQL can keep the stored value
 * (`COALESCE(?, column)`); a field sent as "" clears it. keepMissing = false (create): a missing field is "".
 */
function cleanCustomerDetails(data = {}, { keepMissing = false } = {}) {
  const pick = (key, max) => (keepMissing && data[key] === undefined ? null : cleanText(data[key], max));
  return {
    customer_name: pick('customer_name', LIMITS.name),
    customer_mobile: pick('customer_mobile', LIMITS.mobile),
    customer_address: pick('customer_address', LIMITS.address),
  };
}

module.exports = { LIMITS, cleanText, cleanCustomerDetails };
