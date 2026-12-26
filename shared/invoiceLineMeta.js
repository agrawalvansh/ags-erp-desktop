// shared/invoiceLineMeta.js
// An invoice line is either a NORMAL line (it points at a Price List product; name / size / packing come from that product) or an
// AD-HOC line (2.8.0, "Convert Quick Sale to Invoice": a hand-typed item that is NOT in the Price List and is never added to it —
// the line carries its own name / size / packing, like a quick-sale line does with `is_temporary`).
// The BACKEND decides what is stored: text is trimmed and collapsed to plain text. A text longer than the limits below is REFUSED by
// checkInvoiceLines (never silently cut: a converted quick sale is deleted after the save, so a cut would lose text for good).
const { cleanText } = require('./customerDetails');

const LIMITS = { name: 200, size: 50, packing: 20 };

/**
 * { is_temporary, product_name, product_size, packing_type } for one line of a request.
 * A normal line stores '' in the three text columns (nothing to go stale); an ad-hoc line keeps its cleaned text.
 */
function cleanLineMeta(item) {
  const it = item || {};
  const adhoc = it.is_temporary === 1 || it.is_temporary === true;
  if (!adhoc) return { is_temporary: 0, product_name: '', product_size: '', packing_type: '' };
  return {
    is_temporary: 1,
    product_name: cleanText(it.product_name, LIMITS.name),
    product_size: cleanText(it.product_size, LIMITS.size),
    packing_type: cleanText(it.packing_type, LIMITS.packing),
  };
}

/** The first over-limit text of an ad-hoc line as a message ('' when it fits). Measured on the cleaned text, in characters (code points). */
function overLimitMessage(it) {
  const fields = [['name', it.product_name, LIMITS.name], ['size', it.product_size, LIMITS.size], ['unit', it.packing_type, LIMITS.packing]];
  for (const [label, value, max] of fields) {
    if (Array.from(cleanText(value, Infinity)).length > max) return `the ${label} is longer than ${max} characters`;
  }
  return '';
}

/**
 * Checks every line of an invoices:create / invoices:update request and returns the cleaned meta per line.
 * `productExists(code)` answers whether a row with that code is in `products` (a soft-deleted one counts: old invoices keep
 * pointing at deleted products). The database no longer enforces this (the foreign key to products was dropped in v7).
 * @returns {{ error: string } | { metas: object[] }}
 */
function checkInvoiceLines(items, productExists) {
  const metas = [];
  for (let i = 0; i < items.length; i++) {
    const meta = cleanLineMeta(items[i]);
    const n = i + 1;
    if (meta.is_temporary) {
      if (!meta.product_name) return { error: `Item ${n}: a hand-typed item needs a name` };
      const tooLong = overLimitMessage(items[i]);
      if (tooLong) return { error: `Item ${n}: ${tooLong}` };
    } else if (!productExists(items[i].product_code)) {
      return { error: `Item ${n}: product "${items[i].product_code}" is not in the Price List` };
    }
    metas.push(meta);
  }
  return { metas };
}

module.exports = { LIMITS, cleanLineMeta, checkInvoiceLines };
