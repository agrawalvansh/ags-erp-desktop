// shared/invoiceTotals.js
// ─────────────────────────────────────────────────────────────────────────────
// SINGLE source of truth for invoice money maths (finding A-01).
// Used by: ipcHandlers.js (backend, authoritative), db.js (migrations v2/v3),
//          src/modules/invoice/Invoice.jsx (screen) and, through the screen, the PDF.
// Plain CommonJS on purpose: Electron main `require`s it and Vite bundles it
// (see build.commonjsOptions in vite.config.mjs).
//
// POLICY  ("round once, at the end" — the way Tally / Zoho Books / ERPNext do it)
//   1. line amount = quantity × rate, kept to 3 decimals (shown and used as-is)
//   2. subtotal    = Σ line amounts + packing + freight + riksha   (charges are whole rupees;
//                    if a decimal ever arrives it is simply added)
//   3. grand total = subtotal rounded half-up to the nearest whole rupee — the ONLY rounding
//   4. round off   = grand total − subtotal  (shown as its own line)
//   5. negative quantity / rate / charge is never accepted
//   The grand total is what is printed, stored in invoices.grand_total and copied to
//   customer_maal_account.maal_amount, so screen == PDF == database == ledger.
//
// All arithmetic is done on integers in MILLI-RUPEES (1/1000 ₹) so floats never drift.
// ─────────────────────────────────────────────────────────────────────────────

/** Number → integer thousandths (₹ → milli-₹, kg → grams). NaN for non-numeric input. */
function toMilli(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return NaN;
  // toFixed(6) first removes binary noise such as 1250.4999999999998
  return Math.round(Number((n * 1000).toFixed(6)));
}

/** Whole-rupee rounding (half-up) of any money value; NaN for non-numeric input. Used by the whole-rupee migration. */
function roundToWhole(value) {
  const m = toMilli(value);
  if (Number.isNaN(m)) return NaN;
  const sign = m < 0 ? -1 : 1;
  return sign * Math.floor((Math.abs(m) + 500) / 1000);
}

/** Optional charge fields: empty / null / undefined count as 0. */
const orZero = (value) => (value === '' || value === null || value === undefined ? 0 : toMilli(value));

/** quantity × rate in milli-₹ (3 decimals, half-up). Integer maths only. */
function lineMilli(quantity, rate) {
  const q = toMilli(quantity);
  const r = toMilli(rate);
  if (Number.isNaN(q) || Number.isNaN(r)) return NaN;
  return Math.floor((q * r + 500) / 1000);
}

/** quantity × rate in rupees, 3 decimals. */
const lineAmount = (quantity, rate) => lineMilli(quantity, rate) / 1000;

/**
 * @param {{ items?: Array<{quantity:any, selling_price?:any, sellingPrice?:any}>,
 *           packing?:any, freight?:any, riksha?:any }} input
 * @returns {{ lineAmounts:number[], itemsTotal:number, charges:number, subtotal:number,
 *             grandTotal:number, roundOff:number }}  all in rupees
 */
function calcInvoiceTotals({ items = [], packing = 0, freight = 0, riksha = 0 } = {}) {
  const lines = items.map((it) =>
    lineMilli(it.quantity, it.selling_price !== undefined ? it.selling_price : it.sellingPrice)
  );
  const itemsMilli = lines.reduce((sum, v) => sum + (Number.isNaN(v) ? 0 : v), 0);
  const chargesMilli = [packing, freight, riksha].reduce((sum, c) => sum + (orZero(c) || 0), 0);
  const subtotalMilli = itemsMilli + chargesMilli;
  const grandMilli = Math.floor((subtotalMilli + 500) / 1000) * 1000; // the one and only rounding
  return {
    lineAmounts: lines.map((v) => v / 1000),
    itemsTotal: itemsMilli / 1000,
    charges: chargesMilli / 1000,
    subtotal: subtotalMilli / 1000,
    grandTotal: grandMilli / 1000,
    roundOff: (grandMilli - subtotalMilli) / 1000,
  };
}

/**
 * RATES (product cost / selling price, the rate on an invoice, quick-sale or order line) may carry up to 2 decimals
 * (paise): 4.5, 12.25 … (CHG-027). Amounts owed / paid (payments, ledger, charges, advances) stay whole rupees.
 * Returns a short reason or null. Empty / null / undefined is "no rate" — the caller decides whether that is allowed.
 */
function rateProblem(value) {
  if (value === '' || value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return 'must be a number';
  if (n < 0) return 'cannot be negative';
  if (toMilli(n) % 10 !== 0) return 'can have at most 2 decimals (paise)';
  return null;
}

/**
 * Validates the money part of an invoice / quick-sale payload.
 * @returns {string|null} a user-readable error, or null when valid
 */
function validateInvoiceMoney({ items, packing, freight, riksha }, { requireProduct = true } = {}) {
  if (!Array.isArray(items) || items.length === 0) return 'Add at least one item';
  for (let i = 0; i < items.length; i++) {
    const it = items[i] || {};
    const n = i + 1;
    // Quick Sale lines may be ad-hoc (no catalog product) — they pass requireProduct:false
    if (requireProduct && !it.product_code) return `Item ${n}: product is missing`;
    if (it.quantity === '' || it.quantity === null || !(Number(it.quantity) > 0) || !Number.isFinite(Number(it.quantity))) {
      return `Item ${n}: quantity must be a number greater than 0`;
    }
    if (it.selling_price === '' || it.selling_price === null || !(Number(it.selling_price) >= 0) || !Number.isFinite(Number(it.selling_price))) {
      return `Item ${n}: rate must be a number (0 or more, never negative)`;
    }
    if (rateProblem(it.selling_price)) return `Item ${n}: rate ${rateProblem(it.selling_price)}`;
  }
  const labels = { packing: 'Packing', freight: 'Freight', riksha: 'Riksha' };
  for (const [key, value] of Object.entries({ packing, freight, riksha })) {
    if (value === '' || value === null || value === undefined) continue;
    const n = Number(value);
    if (!Number.isFinite(n)) return `${labels[key]} charge must be a number`;
    if (n < 0) return `${labels[key]} charge cannot be negative`;
  }
  return null;
}

/** Display helper: whole numbers plain, otherwise at least 2 and at most 3 decimals (12.5 → 12.50, 1.255 → 1.255). */
function formatAmount(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  if (Number.isInteger(n)) return String(n);
  const s = n.toFixed(3);
  return s.endsWith('0') ? s.slice(0, -1) : s;
}

/**
 * THE invoice status rule — used by the app (recalculateInvoiceStatus) AND by the migrations (CHG-029), so there is
 * no second copy that could drift. Only payments LINKED to the invoice count.
 *   total = 0 → paid · linked payments ≥ total → paid · linked payments > 0 → partially_paid ·
 *   nothing paid: `overdue` only when the customer has reminders ON, due days > 0 and the due date has passed,
 *   otherwise awaiting_payment.
 * Money is compared in milli-rupees (integers). `today` is a parameter so the rule is testable.
 */
function computeInvoiceStatus({ grandTotal, totalPaid, reminderEnabled = false, paymentDueDays = 0, invoiceDate = null, today = new Date() }) {
  const total = toMilli(grandTotal);
  const paid = toMilli(totalPaid);
  if (total === 0 || paid >= total) return 'paid';
  if (paid > 0) return 'partially_paid';
  if (reminderEnabled && paymentDueDays > 0 && invoiceDate) {
    const dueDate = new Date(new Date(invoiceDate));
    dueDate.setDate(dueDate.getDate() + paymentDueDays);
    const day = new Date(today);
    day.setHours(0, 0, 0, 0);
    dueDate.setHours(0, 0, 0, 0);
    return day > dueDate ? 'overdue' : 'awaiting_payment';
  }
  return 'awaiting_payment';
}

/**
 * Status for an invoice whose grand total was changed by a migration (a stored `overdue` stays `overdue`).
 */
function statusAfterTotalChange({ grandTotal, totalPaid, currentStatus }) {
  const status = computeInvoiceStatus({ grandTotal, totalPaid });
  return status === 'awaiting_payment' && currentStatus === 'overdue' ? 'overdue' : status;
}

/**
 * Migration body: recompute grand_total (+ linked maal_amount) of every invoice that has
 * items, using the policy above. Idempotent. Returns the list of changes.
 * An invoice the customer has ALREADY settled in full keeps its settled amount (float noise
 * only is cleaned) — re-rounding it would invent a new balance on a paid invoice.
 * @param {import('better-sqlite3').Database} db
 */
function recomputeAllInvoices(db) {
  const invoices = db
    .prepare('SELECT invoice_id, customer_id, packing, freight, riksha, grand_total, status FROM invoices')
    .all();
  const getItems = db.prepare('SELECT quantity, selling_price FROM invoice_items WHERE invoice_id = ?');
  const getPaid = db.prepare(
    'SELECT COALESCE(SUM(jama_amount), 0) AS paid FROM customer_jama_account WHERE linked_invoice_id = ?'
  );
  const setInvoice = db.prepare('UPDATE invoices SET grand_total = ?, status = ? WHERE invoice_id = ?');
  // CHG-028: the invoice's ledger row = (this number AND this invoice's customer) — never another customer's entry
  const setMaal = db.prepare('UPDATE customer_maal_account SET maal_amount = ? WHERE maal_invoice_no = ? AND customer_id = ?');

  const changes = [];
  for (const inv of invoices) {
    const items = getItems.all(inv.invoice_id);
    if (items.length === 0) continue; // legacy invoice without lines: keep the stored total
    const t = calcInvoiceTotals({ items, packing: inv.packing, freight: inv.freight, riksha: inv.riksha });
    const totalPaid = getPaid.get(inv.invoice_id).paid;
    const oldMilli = toMilli(inv.grand_total);
    const settled = oldMilli > 0 && toMilli(totalPaid) >= oldMilli;
    const newTotal = settled ? oldMilli / 1000 : t.grandTotal;
    const status = settled
      ? 'paid'
      : statusAfterTotalChange({ grandTotal: newTotal, totalPaid, currentStatus: inv.status });

    // Strict comparison on purpose: 7845.000000000001 must be rewritten to 7845.
    // Status is only re-evaluated when the total actually changes (full status fix = A-03).
    if (inv.grand_total === newTotal) {
      setMaal.run(newTotal, inv.invoice_id, inv.customer_id); // keep the ledger row identical to the invoice
      continue;
    }
    setInvoice.run(newTotal, status, inv.invoice_id);
    setMaal.run(newTotal, inv.invoice_id, inv.customer_id);
    changes.push({ invoice_id: inv.invoice_id, from: inv.grand_total, to: newTotal, oldStatus: inv.status, newStatus: status, settled });
  }
  return changes;
}

module.exports = {
  toMilli,
  roundToWhole,
  lineAmount,
  calcInvoiceTotals,
  validateInvoiceMoney,
  rateProblem,
  formatAmount,
  computeInvoiceStatus,
  statusAfterTotalChange,
  recomputeAllInvoices,
};
