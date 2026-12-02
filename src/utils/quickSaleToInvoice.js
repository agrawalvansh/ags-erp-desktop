// src/utils/quickSaleToInvoice.js
// "Convert Quick Sale to Invoice" (2.8.0) — the two pure steps, kept out of the React pages so they can be tested alone:
//   1. quickSaleLinesToInvoiceItems(qs)      the lines of a saved quick sale -> the line objects the Invoice page shows
//   2. resolveLinesForSave(items, products)  the invoice lines -> the payload lines of `invoices:create`
// The backend creates a missing product INSIDE the invoice transaction (`new_product`) and never changes an existing one;
// this file only decides which lines need that. Nothing here talks to the database.
import { lineAmount } from '../../shared/invoiceTotals';
import { findProductByNameAndSize, generateProductCode, DEFAULT_PACKING_TYPE } from './productUtils';

/** "basmati-rice premium" -> "Basmati Rice Premium" (the same display rule the Invoice / Quick Sale loaders use) */
export function titleCaseName(name) {
  if (!name) return '';
  return String(name).replace(/-/g, ' ').split(' ').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/**
 * Lines of a saved quick sale (the answer of `quickSales:get`) -> Invoice page lines.
 * Customer data is deliberately not part of this: the user chooses the customer on the invoice.
 */
export function quickSaleLinesToInvoiceItems(qs) {
  const rows = qs && Array.isArray(qs.items) ? qs.items : [];
  return rows.map((row) => {
    const code = row.product_code || null;
    const quantity = parseFloat(row.quantity);
    const rate = parseFloat(row.selling_price);
    // `productName` is the DISPLAY name (hyphens shown as spaces, like every loader in the app). `storedName` is the name exactly as it
    // was saved ("Parle-G" stays "Parle-G"): that one is used to find / create the product, so a conversion never renames anything.
    const storedName = String(row.product_name || row.resolved_name || row.product_code || '').trim();
    return {
      code,
      product_code: code,
      productName: titleCaseName(storedName),
      storedName,
      size: row.product_size || row.resolved_size || '',
      quantity: quantity.toFixed(3),
      packingType: row.packing_type || row.resolved_packing_type || '',
      sellingPrice: rate.toFixed(3),
      amount: lineAmount(quantity, rate).toFixed(3),
    };
  });
}

/**
 * Invoice page lines -> `items` of `invoices:create`.
 *  - a line whose code is in the Price List is sent as it is;
 *  - else an existing product with the same name + size (or the same normalised code) is used — its code replaces the line's code,
 *    the line keeps its own rate, the product is not touched;
 *  - else (a hand-typed quick-sale item) the line carries `new_product` so the backend can add it to the Price List.
 * Inputs are not modified.
 */
export function resolveLinesForSave(items, products) {
  const catalog = Array.isArray(products) ? products : [];
  return (items || []).map((it) => {
    const code = it.code || it.product_code || '';
    const line = { product_code: code, quantity: parseFloat(it.quantity), selling_price: parseFloat(it.sellingPrice) };
    if (code && catalog.some((p) => p.code === code)) return line;
    // the name as saved on the quick sale (the display name has its hyphens turned into spaces)
    const name = String(it.storedName || it.productName || '').trim();
    const found = findProductByNameAndSize(name, it.size, catalog);
    if (found) return { ...line, product_code: found.code };
    return {
      ...line,
      product_code: code || generateProductCode(name, it.size),
      new_product: { name, size: String(it.size || '').trim(), packing_type: it.packingType || DEFAULT_PACKING_TYPE },
    };
  });
}
