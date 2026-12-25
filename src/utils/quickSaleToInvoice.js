// src/utils/quickSaleToInvoice.js
// "Convert Quick Sale to Invoice" (2.8.0) — the two pure steps, kept out of the React pages so they can be tested alone:
//   1. quickSaleLinesToInvoiceItems(qs)      the lines of a saved quick sale -> the line objects the Invoice page shows
//   2. resolveLinesForSave(items, products)  the invoice lines -> the payload lines of `invoices:create` / `invoices:update`
//
// THE PRICE LIST IS NEVER TOUCHED BY A CONVERSION. A quick-sale line is a NORMAL invoice line only when its code is in the
// (non-deleted) Price List; every other line — a hand-typed item, or an item whose product was deleted — becomes an AD-HOC invoice
// line (`is_temporary`): it carries its own name / size / packing and the quick-sale rate, exactly like it did on the quick sale.
// Nothing here talks to the database.
import { lineAmount } from '../../shared/invoiceTotals';
import { generateProductCode, capitalizeWordStarts, prettifyCodeName, DEFAULT_PACKING_TYPE } from './productUtils';

/**
 * Lines of a saved quick sale (the answer of `quickSales:get`) -> Invoice page lines.
 * Customer data is deliberately not part of this: the user chooses the customer on the invoice.
 * Every line is marked `fromQs`; whether it is normal or ad-hoc is decided against the Price List by `isAdhocLine`.
 */
export function quickSaleLinesToInvoiceItems(qs) {
  const rows = qs && Array.isArray(qs.items) ? qs.items : [];
  return rows.map((row) => {
    const code = row.product_code || null;
    const quantity = parseFloat(row.quantity);
    const rate = parseFloat(row.selling_price);
    // A name typed on the quick sale is kept exactly (hyphens included: "Parle-G"); only a name that is really a code / Price List
    // legacy name ("miniraj-at-500-gms") is prettified.
    const typed = String(row.product_name || '').trim();
    const productName = typed ? capitalizeWordStarts(typed) : prettifyCodeName(row.resolved_name || row.product_code || '');
    return {
      code,
      product_code: code,
      productName,
      size: row.product_size || row.resolved_size || '',
      quantity: quantity.toFixed(3),
      packingType: row.packing_type || row.resolved_packing_type || '',
      sellingPrice: rate.toFixed(3),
      amount: lineAmount(quantity, rate).toFixed(3),
      fromQs: true,
    };
  });
}

/**
 * Is this invoice line AD-HOC (not in the Price List, carries its own name / size / packing)?
 *  - a saved ad-hoc line (loaded from the invoice, or edited on this screen) has `isTemporary: true`;
 *  - a line copied from a quick sale (`fromQs`) is ad-hoc when its code is not in the Price List (never added, never revived).
 * Any other line is a normal line.
 */
export function isAdhocLine(item, products) {
  if (!item) return false;
  if (item.isTemporary === true) return true;
  if (item.fromQs !== true) return false;
  const code = item.code || item.product_code || '';
  return !(code && (Array.isArray(products) ? products : []).some((p) => p.code === code));
}

/**
 * Invoice page lines -> `items` of `invoices:create` / `invoices:update`. Inputs are not modified.
 *  - a normal line is sent as { product_code, quantity, selling_price };
 *  - an ad-hoc line also sends is_temporary, product_name, product_size, packing_type (the backend stores them on the line;
 *    it never creates or changes a product).
 */
export function resolveLinesForSave(items, products) {
  return (items || []).map((it) => {
    const code = it.code || it.product_code || '';
    const line = { product_code: code, quantity: parseFloat(it.quantity), selling_price: parseFloat(it.sellingPrice) };
    if (!isAdhocLine(it, products)) return line;
    const name = String(it.productName || '').trim();
    return {
      ...line,
      product_code: code || generateProductCode(name, it.size),
      is_temporary: 1,
      product_name: name,
      product_size: String(it.size || '').trim(),
      packing_type: String(it.packingType || '').trim() || DEFAULT_PACKING_TYPE,
    };
  });
}
