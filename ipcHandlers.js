// backend/ipcHandlers.js
// Registers ipcMain handlers that mirror the old Express REST API.
// This lets the renderer communicate with the DB via `window.electron.invoke(channel, payload)`
// Channel naming convention: <entity>:<action>
// E.g.  "products:getAll", "customers:update", "invoices:create" etc.
// Each handler returns either `{ success: true, ... }` or `{ error: "msg" }`.
// -------------------------------------------------------------------

const { calcInvoiceTotals, validateInvoiceMoney, rateProblem, toMilli, computeInvoiceStatus } = require('./shared/invoiceTotals');
const { cleanCustomerDetails } = require('./shared/customerDetails');
const { checkInvoiceLines } = require('./shared/invoiceLineMeta');

// Orders (customer + supplier): never save a zero/negative/non-numeric quantity, rate or advance.
// (Rates may carry up to 2 decimals — CHG-027; advances are whole rupees on the screens; quantity keeps up to 3 decimals.)
function validateOrderMoney(items, rateKey, paymentAmount) {
  for (let i = 0; i < items.length; i++) {
    const n = i + 1;
    const q = items[i] && items[i].quantity;
    if (q === '' || q == null || !Number.isFinite(Number(q)) || Number(q) <= 0) return `Item ${n}: quantity must be a number greater than 0`;
    const r = items[i][rateKey];
    if (r !== '' && r != null && (!Number.isFinite(Number(r)) || Number(r) < 0)) return `Item ${n}: rate must be a number, never negative`;
    if (rateProblem(r)) return `Item ${n}: rate ${rateProblem(r)}`;
  }
  if (paymentAmount !== '' && paymentAmount != null && (!Number.isFinite(Number(paymentAmount)) || Number(paymentAmount) < 0)) {
    return 'Payment amount must be a number, never negative';
  }
  return null;
}

module.exports = function registerIpcHandlers(ipcMain, db) {
  if (!ipcMain || !db) throw new Error('ipcHandlers: ipcMain & db are required');

  // Utility ----------------------------------------------------------
  const wrap = fn => {
    return async (event, ...args) => {
      try {
        return await fn(...args);
      } catch (err) {
        console.error('IPC handler error:', err);
        return { error: err.message };
      }
    };
  };

  // ─── Invoice Status Helper ────────────────────────────────────────────────
  /**
   * Recalculates and saves the correct status for an invoice.
   * Called any time payments or invoice total change.
   * Also manages overdue notifications: creates when overdue, deletes when no longer overdue.
   * Returns the new status string.
   */
  function recalculateInvoiceStatus(invoice_id) {
    const invoice = db.prepare(`
      SELECT i.grand_total, i.invoice_date, i.payment_due_days, i.customer_id,
             i.status AS old_status, c.reminder_enabled, c.name AS customer_name
      FROM invoices i
      JOIN customers c ON c.customer_id = i.customer_id
      WHERE i.invoice_id = ?
    `).get(invoice_id)

    if (!invoice) return null

    const { total_paid } = db.prepare(`
      SELECT COALESCE(SUM(jama_amount), 0) AS total_paid
      FROM customer_jama_account
      WHERE linked_invoice_id = ?
    `).get(invoice_id)

    // CHG-029: the ONE status rule, shared with the migrations (shared/invoiceTotals.js)
    const status = computeInvoiceStatus({
      grandTotal: invoice.grand_total,
      totalPaid: total_paid,
      reminderEnabled: invoice.reminder_enabled === 1,
      paymentDueDays: invoice.payment_due_days,
      invoiceDate: invoice.invoice_date,
    })

    db.prepare('UPDATE invoices SET status = ? WHERE invoice_id = ?')
      .run(status, invoice_id)

    // Manage overdue notifications
    const reminderKey = `overdue_invoice_${invoice_id}`
    if (status === 'overdue' && invoice.old_status !== 'overdue') {
      // Create notification if not already present.
      // INSERT OR IGNORE handles the unique reminder_key constraint — no try/catch needed.
      const pendingAmount = invoice.grand_total - total_paid
      db.prepare(`
        INSERT OR IGNORE INTO notifications
          (type, account_id, account_name, invoice_no, invoice_date,
           pending_amount, message, is_read, created_at, reminder_key)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      `).run(
        'invoice_overdue',
        invoice.customer_id,
        invoice.customer_name,
        invoice_id,
        invoice.invoice_date,
        pendingAmount,
        `Invoice ${invoice_id} for ${invoice.customer_name}: ₹${pendingAmount.toLocaleString('en-IN')} overdue`,
        new Date().toISOString(),
        reminderKey
      )
    } else if (invoice.old_status === 'overdue' && status !== 'overdue') {
      // Clear notification when no longer overdue
      db.prepare('DELETE FROM notifications WHERE reminder_key = ?').run(reminderKey)
    } else if (status === 'overdue') {
      // Still overdue: the invoice may have moved to another customer or changed its total — keep the notice in step
      const pendingAmount = invoice.grand_total - total_paid
      db.prepare(`UPDATE notifications SET account_id = ?, account_name = ?, pending_amount = ?, message = ? WHERE reminder_key = ?`)
        .run(invoice.customer_id, invoice.customer_name, pendingAmount,
          `Invoice ${invoice_id} for ${invoice.customer_name}: ₹${pendingAmount.toLocaleString('en-IN')} overdue`, reminderKey)
    }

    // Clear the daily-scan notification for this invoice's maal entry when paid
    if (status === 'paid') {
      // CHG-026: an invoice's ledger row = (this invoice number AND this invoice's customer)
      const maalEntry = db.prepare(
        'SELECT id FROM customer_maal_account WHERE maal_invoice_no = ? AND customer_id = ?'
      ).get(invoice_id, invoice.customer_id)
      if (maalEntry) {
        db.prepare('DELETE FROM notifications WHERE reminder_key = ?')
          .run(`customer:maal:${maalEntry.id}`)
      }
    }

    return status
  }
  // ─────────────────────────────────────────────────────────────────────────

  // -----------------------
  // Products CRUD
  // -----------------------
  // WHERE / ORDER BY shared by products:getAll (page rows) and products:locate (which page is a
  // product on) — they MUST stay identical or the two disagree. `code` is the tie-break so rows with
  // equal sort values keep a fixed order (no row repeated/skipped between pages).
  const PRODUCT_SORT_COLUMNS = ['code', 'name', 'size', 'packing_type', 'cost_price', 'selling_price', 'updated_at', 'marathi_name', 'marathi_status'];
  function productsQueryParts({ search, sortBy, sortDir }) {
    let where = '(is_deleted = 0 OR is_deleted IS NULL)';
    const params = [];
    if (search) {
      where += ' AND (name LIKE ? OR code LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }
    let orderBy = '';
    if (sortBy && PRODUCT_SORT_COLUMNS.includes(sortBy)) {
      const dir = String(sortDir).toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
      orderBy = ` ORDER BY ${sortBy} ${dir}, code ASC`;
    }
    return { where, params, orderBy };
  }

  ipcMain.handle('products:getAll', wrap((payload = {}) => {
    const { page, limit, search, sortBy, sortDir } = payload;
    const { where, params, orderBy } = productsQueryParts({ search, sortBy, sortDir });
    let query = `SELECT * FROM products WHERE ${where}${orderBy}`;
    const countQuery = `SELECT COUNT(*) as count FROM products WHERE ${where}`;

    if (limit) {
      const offset = (page ? Math.max(page - 1, 0) : 0) * limit;
      query += ' LIMIT ? OFFSET ?';
      const rows = db.prepare(query).all(...params, limit, offset);
      const total = db.prepare(countQuery).get(...params).count;
      return { data: rows.map(r => ({ ...r })), total, page: page || 1, limit };
    }

    // Legacy unpaginated array response
    const rows = db.prepare(query).all(...params);
    return rows.map(r => ({ ...r }));
  }));

  // Which page of the (searched/sorted) product list holds `code`? Used to jump back to an edited row.
  ipcMain.handle('products:locate', wrap((payload = {}) => {
    const { code, limit, search, sortBy, sortDir } = payload;
    if (!code) return { error: 'Product code is required' };
    const { where, params, orderBy } = productsQueryParts({ search, sortBy, sortDir });
    const codes = db.prepare(`SELECT code FROM products WHERE ${where}${orderBy}`).all(...params).map((r) => r.code);
    const index = codes.indexOf(code);
    if (index < 0) return { found: false, total: codes.length };
    const size = Number(limit) > 0 ? Number(limit) : Math.max(codes.length, 1);
    return { found: true, index, page: Math.floor(index / size) + 1, total: codes.length };
  }));

  // Google Input Tools transliteration helper (English script → Devanagari script)
  // NOT translation — "Sugar" → "शुगर" (not "साखर")
  async function transliterateToMarathi(text) {
    try {
      if (!text || !text.trim()) return null;
      // Split into words, transliterate alphabetic words, keep numbers/special chars
      const words = text.split(/\s+/);
      const result = [];
      let hasAlphaWords = false;  // tracks if there were words to transliterate
      let anyTranslated = false;  // tracks if at least one word was successfully transliterated
      for (const word of words) {
        // If the word is purely numeric or special chars, keep as-is
        if (/^[^a-zA-Z]+$/.test(word)) {
          result.push(word);
          continue;
        }
        hasAlphaWords = true;
        const url = `https://inputtools.google.com/request?text=${encodeURIComponent(word)}&itc=mr-t-i0-und&num=1`;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        try {
          const res = await fetch(url, { signal: controller.signal });
          clearTimeout(timeout);
          if (!res.ok) { result.push(word); continue; }
          const data = await res.json();
          // Response: ["SUCCESS",[["word",["transliterated",...]]]]
          if (data[0] === 'SUCCESS' && data[1] && data[1][0] && data[1][0][1] && data[1][0][1][0]) {
            result.push(data[1][0][1][0]);
            anyTranslated = true;
          } else {
            result.push(word); // fallback to original
          }
        } catch (fetchErr) {
          // clearTimeout is safe to call even after the timer has already fired —
          // it is a no-op in that case, so calling it here is always correct.
          clearTimeout(timeout);
          if (fetchErr.name === 'AbortError') {
            // Request timed out (5 s) — treat as offline, fall back to original word
            console.warn(`[transliterate] Timeout for word "${word}" — falling back`);
          } else {
            // Genuine network error (DNS failure, refused connection, etc.)
            console.warn(`[transliterate] Network error for word "${word}": ${fetchErr.message}`);
          }
          // In both cases fall back to the untransliterated word so the caller
          // can decide whether to retry (anyTranslated will remain false if
          // no word succeeded, causing transliterateToMarathi to return null).
          result.push(word);
        }
      }
      // If there were words to transliterate but NONE succeeded, it means no internet
      if (hasAlphaWords && !anyTranslated) return null;
      return result.join(' ');
    } catch (err) {
      console.error('Transliteration error:', err.message);
      return null;
    }
  }

  // CHG-027: product prices are rates — up to 2 decimals, never negative (empty cost price = not set)
  const productPriceError = ({ cost_price, selling_price }) => {
    const c = rateProblem(cost_price); if (c) return `Cost price ${c}`;
    const s = rateProblem(selling_price); if (s) return `Selling price ${s}`;
    return null;
  };

  ipcMain.handle('products:create', wrap(async (prod) => {
    const { code, name, size, packing_type, cost_price, selling_price } = prod;
    if (!code || !name) return { error: 'Missing required fields' };
    const priceError = productPriceError(prod); if (priceError) return { error: priceError };
    const now = new Date().toISOString();
    db.prepare(`
        INSERT INTO products (code, name, size, packing_type, cost_price, selling_price, is_deleted, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?)
        ON CONFLICT(code) DO UPDATE SET
            name = excluded.name,
            size = excluded.size,
            packing_type = excluded.packing_type,
            cost_price = CASE WHEN excluded.cost_price IS NULL OR excluded.cost_price = 0 THEN products.cost_price ELSE excluded.cost_price END,
            selling_price = excluded.selling_price,
            is_deleted = 0,
            updated_at = excluded.updated_at,
            marathi_name = CASE WHEN products.name IS NOT excluded.name THEN NULL ELSE products.marathi_name END,
            marathi_status = CASE WHEN products.name IS NOT excluded.name THEN NULL ELSE products.marathi_status END
      `).run(code, name, size, packing_type, cost_price, selling_price, now);

    // Auto-transliterate to Marathi (non-blocking, never fails product creation)
    try {
      const marathiName = await transliterateToMarathi(name);
      if (marathiName) {
        db.prepare("UPDATE products SET marathi_name = ?, marathi_status = 'transliterated' WHERE code = ?").run(marathiName, code);
      }
    } catch (e) { console.error('Marathi auto-transliterate failed (non-critical):', e.message); }

    return { success: true };
  }));

  ipcMain.handle('products:get', wrap((code) => {
    const row = db.prepare('SELECT * FROM products WHERE code = ? AND (is_deleted = 0 OR is_deleted IS NULL)').get(code);
    return row || { error: 'Product not found' };
  }));

  ipcMain.handle('products:update', wrap(async (prod) => {
    const { code, name, size, packing_type, cost_price, selling_price } = prod;
    const priceError = productPriceError(prod); if (priceError) return { error: priceError };

    // Check if name or selling_price changed
    const existing = db.prepare('SELECT name, selling_price FROM products WHERE code = ?').get(code);
    const nameChanged = existing && existing.name !== name;
    const priceChanged = existing && existing.selling_price !== selling_price;

    // Only update updated_at when selling_price changes
    let res;
    if (priceChanged) {
      const now = new Date().toISOString();
      res = db.prepare(`
          UPDATE products SET name = ?, size = ?, packing_type = ?, cost_price = ?, selling_price = ?, updated_at = ?
          WHERE code = ? AND (is_deleted = 0 OR is_deleted IS NULL)
        `).run(name, size, packing_type, cost_price, selling_price, now, code);
    } else {
      res = db.prepare(`
          UPDATE products SET name = ?, size = ?, packing_type = ?, cost_price = ?, selling_price = ?
          WHERE code = ? AND (is_deleted = 0 OR is_deleted IS NULL)
        `).run(name, size, packing_type, cost_price, selling_price, code);
    }

    if (res.changes && nameChanged) {
      // Name changed — re-transliterate marathi_name (non-blocking)
      try {
        const marathiName = await transliterateToMarathi(name);
        if (marathiName) {
          db.prepare("UPDATE products SET marathi_name = ?, marathi_status = 'transliterated' WHERE code = ?").run(marathiName, code);
        } else {
          db.prepare("UPDATE products SET marathi_name = NULL, marathi_status = NULL WHERE code = ?").run(code);
        }
      } catch (e) { console.error('Marathi re-transliterate failed (non-critical):', e.message); }
    }

    return res.changes ? { success: true } : { error: 'Product not found' };
  }));


  // Soft delete product (mark as deleted instead of removing)
  ipcMain.handle('products:delete', wrap((code) => {
    // Handle soft deletion of products with empty/blank codes
    if (!code || code.trim() === '') {
      // Soft delete products where code is empty or null
      const res = db.prepare(`
          UPDATE products SET is_deleted = 1 
          WHERE code IS NULL OR code = '' OR TRIM(code) = ''
        `).run();
      return res.changes ? { success: true, deleted: res.changes } : { error: 'No blank products found' };
    }
    // Soft delete by code
    const res = db.prepare('UPDATE products SET is_deleted = 1 WHERE code = ?').run(code);
    return res.changes ? { success: true } : { error: 'Product not found' };
  }));


  // -----------------------
  // Customers CRUD
  // -----------------------
  ipcMain.handle('customers:getAll', wrap((payload = {}) => {
    const { page, limit, search, sortBy, sortDir } = payload;
    let query = 'SELECT * FROM customers';
    let countQuery = 'SELECT COUNT(*) as count FROM customers';
    const params = [];

    if (search) {
      query += ' WHERE name LIKE ? OR customer_id LIKE ?';
      countQuery += ' WHERE name LIKE ? OR customer_id LIKE ?';
      params.push(`%${search}%`, `%${search}%`);
    }

    if (sortBy) {
      const allowedSortColumns = ['customer_id', 'name', 'phone', 'email', 'address', 'gstin', 'reminder_enabled', 'reminder_days'];
      if (allowedSortColumns.includes(sortBy)) {
        const dir = String(sortDir).toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
        query += ` ORDER BY ${sortBy} ${dir}`;
      }
    }

    if (limit) {
      const offset = (page ? Math.max(page - 1, 0) : 0) * limit;
      query += ' LIMIT ? OFFSET ?';
      const rows = db.prepare(query).all(...params, limit, offset);
      const total = db.prepare(countQuery).get(...params).count;
      return { data: rows.map(r => ({ ...r })), total, page: page || 1, limit };
    }

    // Legacy unpaginated array response
    return db.prepare(query).all(...params);
  }));

  ipcMain.handle('customers:get', wrap((customer_id) => {
    const row = db.prepare('SELECT * FROM customers WHERE customer_id = ?').get(customer_id);
    return row || { error: 'Customer not found' };
  }));

  ipcMain.handle('customers:create', wrap((cust) => {
    const { customer_id, name, address, mobile } = cust;
    db.prepare(`INSERT INTO customers (customer_id, name, address, mobile) VALUES (?, ?, ?, ?)`)
      .run(customer_id, name, address, mobile);
    return { success: true };
  }));

  ipcMain.handle('customers:update', wrap((cust) => {
    const { customer_id, name, address, mobile, reminder_enabled, reminder_days } = cust;
    // A-06: the reminder fields are changed ONLY when they are sent. (Editing a name / mobile used to switch the reminders off silently.)
    const re = reminder_enabled === undefined || reminder_enabled === null ? null : (reminder_enabled ? 1 : 0);
    const rd = reminder_days === undefined || reminder_days === null ? null : (Number(reminder_days) || 0);
    const res = db.prepare(`UPDATE customers SET name = ?, address = ?, mobile = ?,
                              reminder_enabled = CASE WHEN ? IS NULL THEN reminder_enabled ELSE ? END,
                              reminder_days    = CASE WHEN ? IS NULL THEN reminder_days ELSE ? END
                            WHERE customer_id = ?`)
      .run(name, address, mobile, re, re, rd, rd, customer_id);
    return res.changes ? { success: true } : { error: 'Customer not found' };
  }));

  ipcMain.handle('customers:checkDependencies', wrap((customer_id) => {
    if (!customer_id) return { error: 'Customer ID is required' };
    const maalCount = db.prepare('SELECT COUNT(*) AS cnt FROM customer_maal_account WHERE customer_id = ?').get(customer_id).cnt;
    const jamaCount = db.prepare('SELECT COUNT(*) AS cnt FROM customer_jama_account WHERE customer_id = ?').get(customer_id).cnt;
    const invoiceCount = db.prepare('SELECT COUNT(*) AS cnt FROM invoices WHERE customer_id = ?').get(customer_id).cnt;
    const orderCount = db.prepare('SELECT COUNT(*) AS cnt FROM customer_orders WHERE customer_id = ?').get(customer_id).cnt;
    return { maalCount, jamaCount, invoiceCount, orderCount, hasDependencies: maalCount > 0 || jamaCount > 0 || invoiceCount > 0 || orderCount > 0 };
  }));

  ipcMain.handle('customers:delete', wrap((customer_id) => {
    const res = db.prepare('DELETE FROM customers WHERE customer_id = ?').run(customer_id);
    return res.changes ? { success: true } : { error: 'Customer not found' };
  }));

  // Bulk delete filtered maal + jama entries for a customer
  ipcMain.handle('customers:bulkDeleteEntries', wrap((data) => {
    const { customer_id, maalRows = [], jamaIds = [] } = data;
    // CHG-026: every delete is limited to THIS customer, and manual ledger rows are identified by their row id
    // (numbers are not unique: "123" is used by 9 different customers on the real data).
    // maalRows: [{ ledgerId (row id, manual rows), invoiceId, isLinkedToInvoice }]
    // jamaIds: [transactionId]
    if (!customer_id) return { error: 'Customer ID is required' };
    const touchedInvoices = new Set();
    const run = db.transaction(() => {
      let count = 0;
      for (const row of maalRows) {
        if (row.isLinkedToInvoice && row.invoiceId) {
          const own = db.prepare('SELECT 1 FROM invoices WHERE invoice_id = ? AND customer_id = ?').get(row.invoiceId, customer_id);
          if (!own) continue;
          // Cascade (same as invoices:delete): items, the invoice, its payments and overdue notice, this customer's ledger row
          db.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(row.invoiceId);
          db.prepare('DELETE FROM invoices WHERE invoice_id = ? AND customer_id = ?').run(row.invoiceId, customer_id);
          count += db.prepare('DELETE FROM customer_jama_account WHERE linked_invoice_id = ? AND customer_id = ?').run(row.invoiceId, customer_id).changes;
          db.prepare('DELETE FROM notifications WHERE reminder_key = ?').run(`overdue_invoice_${row.invoiceId}`);
          const res = db.prepare('DELETE FROM customer_maal_account WHERE maal_invoice_no = ? AND customer_id = ?').run(row.invoiceId, customer_id);
          count += res.changes;
        } else if (Number.isInteger(Number(row.ledgerId)) && Number(row.ledgerId) > 0) {
          // manual entry: exactly this row, never an invoice's own ledger row
          const res = db.prepare(`DELETE FROM customer_maal_account WHERE id = ? AND customer_id = ?
                                    AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.invoice_id = customer_maal_account.maal_invoice_no
                                                      AND i.customer_id = customer_maal_account.customer_id)`).run(Number(row.ledgerId), customer_id);
          count += res.changes;
        }
      }
      for (const jId of jamaIds) {
        const linked = db.prepare('SELECT linked_invoice_id AS li FROM customer_jama_account WHERE id = ? AND customer_id = ?').get(jId, customer_id);
        const res = db.prepare('DELETE FROM customer_jama_account WHERE id = ? AND customer_id = ?').run(jId, customer_id);
        count += res.changes;
        if (res.changes && linked && linked.li) touchedInvoices.add(linked.li);
      }
      return count;
    });
    const deleted = run();
    // R-04: an invoice whose payment just went must not stay "paid" (invoices that were deleted are skipped by the function)
    for (const invoiceId of touchedInvoices) recalculateInvoiceStatus(invoiceId);
    return { success: true, deletedCount: deleted };
  }));


  // Legacy aliases for BuyerAccountDetail -----------------------
  ipcMain.handle('invoices:getByCustomer', wrap((customer_id) => {
    const rows = db.prepare(`
        SELECT * FROM (
          SELECT i.invoice_id     AS invoice_id,
                i.invoice_date   AS invoice_date,
                i.grand_total    AS grand_total,
                i.remark         AS remark,
                i.status         AS status,
                i.payment_due_days AS payment_due_days,
                'invoice'        AS source,
                NULL             AS ledger_id
            FROM invoices i
          WHERE i.customer_id = ?
          UNION ALL
          SELECT m.maal_invoice_no AS invoice_id,
                m.maal_date       AS invoice_date,
                m.maal_amount     AS grand_total,
                m.maal_remark     AS remark,
                NULL              AS status,
                NULL              AS payment_due_days,
                'maal_only'      AS source,
                m.id              AS ledger_id
            FROM customer_maal_account m
          WHERE m.customer_id = ?
            -- CHG-026: a ledger row is "an invoice's own row" only when the invoice belongs to the SAME customer
            AND NOT EXISTS (SELECT 1 FROM invoices i2 WHERE i2.invoice_id = m.maal_invoice_no AND i2.customer_id = m.customer_id)
        )
        ORDER BY invoice_date DESC
      `).all(customer_id, customer_id);
    return rows;
  }));

  ipcMain.handle('transactions:getByCustomer', wrap((customer_id) => {
    const rows = db.prepare(`
        SELECT id AS transaction_id,
              jama_date  AS date,
              jama_txn_type AS txn_type,
              jama_amount AS amount,
              jama_remark AS remark
          FROM customer_jama_account
        WHERE customer_id = ?
        ORDER BY jama_date DESC, id DESC
      `).all(customer_id);
    return rows;
  }));


  // -----------------------
  // Invoices
  // -----------------------


  // Invoice lines (2.8.0): the one INSERT for create and update. A normal line stores '' / 0 in the last four columns.
  // (prepared when a handler runs, not at registration: a file with a schema problem must reach the start-up error dialog, not crash here)
  const prepareInsertInvoiceItem = () => db.prepare(
    'INSERT INTO invoice_items (invoice_id, product_code, quantity, selling_price, product_name, product_size, packing_type, is_temporary) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  )
  // a soft-deleted product counts: old invoices keep pointing at products that were deleted later
  const productExists = (code) => !!db.prepare('SELECT 1 FROM products WHERE code = ?').get(code)

  // Helper to get next invoice id - ONLY PREVIEWS, does NOT consume the number
  ipcMain.handle('invoices:getNextId', wrap(() => {
    const seq = db.prepare("SELECT last_number FROM document_sequences WHERE doc_type = 'invoice'").get();
    return { next_id: `E-${(seq.last_number || 0) + 1}` };
  }));

  ipcMain.handle('invoices:get', wrap((invoice_id) => {
    const header = db.prepare('SELECT * FROM invoices WHERE invoice_id = ?').get(invoice_id)
    if (!header) return { error: 'Invoice not found' }

    // An ad-hoc line (2.8.0, is_temporary = 1) has no Price List product: it brings its own name / size / packing, and the join
    // is ignored for it even if a product with the same code appears in the Price List later.
    const items = db.prepare(`
      SELECT ii.invoice_id, ii.product_code, ii.quantity, ii.selling_price, ii.is_temporary,
             CASE WHEN ii.is_temporary = 1 THEN ii.product_name ELSE p.name END AS product_name,
             CASE WHEN ii.is_temporary = 1 THEN ii.product_size ELSE p.size END AS size,
             CASE WHEN ii.is_temporary = 1 THEN ii.packing_type ELSE p.packing_type END AS packing_type
      FROM invoice_items ii
      LEFT JOIN products p ON p.code = ii.product_code
      WHERE ii.invoice_id = ?
      ORDER BY ii.id
    `).all(invoice_id)

    // Fetch ALL payments linked to this invoice
    const payments = db.prepare(`
      SELECT id, jama_date AS payment_date, jama_txn_type AS payment_type,
             jama_amount AS payment_amount, jama_remark AS remark
      FROM customer_jama_account
      WHERE linked_invoice_id = ?
      ORDER BY jama_date ASC
    `).all(invoice_id)

    // Sum as integers (milli-₹) so 0.1 + 0.2 style drift never reaches the UI/PDF
    const totalPaidMilli = payments.reduce((sum, p) => sum + toMilli(p.payment_amount), 0)
    const totalPaid = totalPaidMilli / 1000
    const balanceDue = Math.max(0, toMilli(header.grand_total) - totalPaidMilli) / 1000

    return {
      ...header,
      items,
      payments,        // array of all payment entries
      total_paid: totalPaid,
      balance_due: balanceDue
    }
  }));

  ipcMain.handle('invoices:update', wrap((invoice) => {
    const {
      id: invoice_id, customer_id, invoice_date, remark = '',
      packing = 0, freight = 0, riksha = 0, items,
      invoice_time = null, is_private_note = 0, payment_due_days = 0
    } = invoice

    if (!invoice_id || !customer_id || !invoice_date || !Array.isArray(items) || items.length === 0) {
      return { error: 'Missing required fields' }
    }

    const moneyError = validateInvoiceMoney({ items, packing, freight, riksha })
    if (moneyError) return { error: moneyError }
    // 2.8.0: the foreign key to products is gone — a normal line must name a product that exists, an ad-hoc line needs a name
    const lineCheck = checkInvoiceLines(items, productExists)
    if (lineCheck.error) return { error: lineCheck.error }
    // A-01: backend is authoritative — lines kept to 3 decimals, rounded ONCE to a whole rupee
    const { grandTotal } = calcInvoiceTotals({ items, packing, freight, riksha })

    // CHG-026: the invoice's ledger row is found by (number AND the customer the invoice has NOW).
    const previous = db.prepare('SELECT customer_id FROM invoices WHERE invoice_id = ?').get(invoice_id)
    if (!previous) return { error: 'Invoice not found' }

    const insertInvoiceItem = prepareInsertInvoiceItem()
    const updateTxn = db.transaction(() => {
      db.prepare(`
        UPDATE invoices
        SET customer_id = ?, invoice_date = ?, remark = ?, packing = ?, freight = ?,
            riksha = ?, grand_total = ?, invoice_time = ?, is_private_note = ?,
            payment_due_days = ?
        WHERE invoice_id = ?
      `).run(
        customer_id, invoice_date, remark, packing, freight, riksha,
        grandTotal, invoice_time, is_private_note ? 1 : 0,
        payment_due_days, invoice_id
      )

      db.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(invoice_id)
      for (let i = 0; i < items.length; i++) {
        const it = items[i], m = lineCheck.metas[i]
        insertInvoiceItem.run(invoice_id, it.product_code, it.quantity, it.selling_price, m.product_name, m.product_size, m.packing_type, m.is_temporary)
      }

      const publicRemark = is_private_note ? '' : remark
      db.prepare(`
        UPDATE customer_maal_account
        SET customer_id = ?, maal_date = ?, maal_amount = ?, maal_remark = ?
        WHERE maal_invoice_no = ? AND customer_id = ?
      `).run(customer_id, invoice_date, grandTotal, publicRemark, invoice_id, previous.customer_id)

      // A-07: the payments of this invoice belong to whoever owns the invoice now (before: they stayed on the old customer)
      if (previous.customer_id !== customer_id) {
        db.prepare('UPDATE customer_jama_account SET customer_id = ? WHERE linked_invoice_id = ? AND customer_id = ?')
          .run(customer_id, invoice_id, previous.customer_id)
      }
    })

    updateTxn()
    // Grand total may have changed — recalculate status
    recalculateInvoiceStatus(invoice_id)
    return { success: true }
  }));



  // -----------------------
  // Customer Orders
  // -----------------------
  ipcMain.handle('cusOrders:getAll', wrap(() => {
    const rows = db.prepare(`
        SELECT o.order_id,
              o.status,
              o.customer_id,
              c.name     AS customer_name,
              o.order_date,
              o.remark,
              COUNT(oi.id) AS item_count,
              IFNULL(SUM(oi.quantity), 0) AS total_quantity
          FROM customer_orders o
          LEFT JOIN customers c ON c.customer_id = o.customer_id
          LEFT JOIN customer_order_items oi ON oi.order_id = o.order_id
        GROUP BY o.order_id
        ORDER BY o.order_date DESC, o.order_id DESC
      `).all();
    return rows;
  }));

  ipcMain.handle('cusOrders:getNextId', wrap(() => {
    // Preview next ID (sequence only)
    const seq = db.prepare("SELECT last_number FROM document_sequences WHERE doc_type = 'customer_order'").get();
    return { next_id: `O-C-${(seq ? seq.last_number : 0) + 1}` };
  }));

  ipcMain.handle('cusOrders:create', wrap((data) => {
    const { customer_id, order_date, remark = '', status = 'Received', items,
      payment_amount = 0, payment_type = 'Cash', payment_date = null } = data;
    if (!customer_id || !order_date || !Array.isArray(items) || items.length === 0) {
      return { error: 'Missing required fields' };
    }
    const orderMoneyError = validateOrderMoney(items, 'selling_price', payment_amount);
    if (orderMoneyError) return { error: orderMoneyError };

    const ensureProduct = db.prepare('INSERT OR IGNORE INTO products (code, name) VALUES (?, ?)');
    const createTxn = db.transaction(() => {
      // Generate order ID: always increment sequence
      db.prepare("UPDATE document_sequences SET last_number = last_number + 1 WHERE doc_type = 'customer_order'").run();
      const seq = db.prepare("SELECT last_number FROM document_sequences WHERE doc_type = 'customer_order'").get();
      const orderNum = seq.last_number;
      const newOrderId = `O-C-${orderNum}`;

      db.prepare('INSERT INTO customer_orders (order_id, customer_id, order_date, remark, status) VALUES (?, ?, ?, ?, ?)')
        .run(newOrderId, customer_id, order_date, remark, status);

      const insertItem = db.prepare('INSERT INTO customer_order_items (order_id, product_code, product_name, product_size, packing_type, quantity, selling_price, item_remark, is_temporary) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const it of items) {
        // Only ensureProduct for non-temporary (DB) products
        if (it.product_code && !it.is_temporary) {
          ensureProduct.run(it.product_code, it.product_code);
        }
        insertItem.run(
          newOrderId,
          it.product_code || null,
          it.product_name || '',
          it.product_size || '',
          it.packing_type || '',
          it.quantity,
          it.selling_price != null && it.selling_price !== '' ? parseFloat(it.selling_price) : null,
          it.item_remark || '',
          it.is_temporary ? 1 : 0
        );
      }

      // Create Jama entry if payment amount > 0
      const paymentAmt = parseFloat(payment_amount) || 0;
      if (paymentAmt > 0) {
        const payDate = payment_date || order_date;
        const paymentRemark = `Order ${newOrderId}`;
        db.prepare(`INSERT INTO customer_jama_account (customer_id, jama_date, jama_txn_type, jama_amount, jama_remark)
                      VALUES (?, ?, ?, ?, ?)`)
          .run(customer_id, payDate, payment_type, paymentAmt, paymentRemark);
      }

      return newOrderId;
    });
    const newOrderId = createTxn();
    return { success: true, order_id: newOrderId };
  }));

  ipcMain.handle('cusOrders:get', wrap((order_id) => {
    const header = db.prepare('SELECT * FROM customer_orders WHERE order_id = ?').get(order_id);
    if (!header) return { error: 'Order not found' };
    const items = db.prepare(`
      SELECT oi.*, p.name AS resolved_name, p.size AS resolved_size, p.packing_type AS resolved_packing_type
      FROM customer_order_items oi
      LEFT JOIN products p ON p.code = oi.product_code AND oi.is_temporary = 0
      WHERE oi.order_id = ?
    `).all(order_id);

    // Check for linked payment (Jama entry with remark "Order {order_id}")
    const paymentRemark = `Order ${order_id}`;
    const linkedPayment = db.prepare(
      `SELECT id, jama_date AS payment_date, jama_txn_type AS payment_type, jama_amount AS payment_amount
        FROM customer_jama_account 
        WHERE jama_remark = ?`
    ).get(paymentRemark);

    return {
      ...header,
      items,
      payment_amount: linkedPayment ? linkedPayment.payment_amount : 0,
      payment_type: linkedPayment ? linkedPayment.payment_type : 'Cash',
      payment_date: linkedPayment ? linkedPayment.payment_date : null,
      payment_id: linkedPayment ? linkedPayment.id : null
    };
  }));

  ipcMain.handle('cusOrders:update', wrap((data) => {
    const { id, order_id, customer_id, order_date, remark = '', status = 'Received', items,
      payment_amount = 0, payment_type = 'Cash', payment_date = null } = data;
    const orderId = id || order_id;
    if (!orderId || !customer_id || !order_date || !Array.isArray(items) || items.length === 0) {
      return { error: 'Missing required fields' };
    }
    const orderMoneyError = validateOrderMoney(items, 'selling_price', payment_amount);
    if (orderMoneyError) return { error: orderMoneyError };
    const updateTxn = db.transaction(() => {
      db.prepare('UPDATE customer_orders SET customer_id = ?, order_date = ?, remark = ?, status = ? WHERE order_id = ?')
        .run(customer_id, order_date, remark, status, orderId);
      db.prepare('DELETE FROM customer_order_items WHERE order_id = ?').run(orderId);
      const insertItem = db.prepare('INSERT INTO customer_order_items (order_id, product_code, product_name, product_size, packing_type, quantity, selling_price, item_remark, is_temporary) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      const ensureProduct = db.prepare('INSERT OR IGNORE INTO products (code, name) VALUES (?, ?)');
      for (const it of items) {
        if (it.product_code && !it.is_temporary) {
          ensureProduct.run(it.product_code, it.product_code);
        }
        insertItem.run(
          orderId,
          it.product_code || null,
          it.product_name || '',
          it.product_size || '',
          it.packing_type || '',
          it.quantity,
          it.selling_price != null && it.selling_price !== '' ? parseFloat(it.selling_price) : null,
          it.item_remark || '',
          it.is_temporary ? 1 : 0
        );
      }

      // Handle payment/advance (Jama entry management)
      const paymentRemark = `Order ${orderId}`;
      const existingPayment = db.prepare(
        `SELECT id FROM customer_jama_account WHERE jama_remark = ?`
      ).get(paymentRemark);

      const paymentAmt = parseFloat(payment_amount) || 0;

      if (paymentAmt > 0) {
        const payDate = payment_date || order_date;
        if (existingPayment) {
          db.prepare(`UPDATE customer_jama_account SET customer_id = ?, jama_date = ?, jama_txn_type = ?, jama_amount = ? WHERE id = ?`)
            .run(customer_id, payDate, payment_type, paymentAmt, existingPayment.id);
        } else {
          db.prepare(`INSERT INTO customer_jama_account (customer_id, jama_date, jama_txn_type, jama_amount, jama_remark)
                        VALUES (?, ?, ?, ?, ?)`)
            .run(customer_id, payDate, payment_type, paymentAmt, paymentRemark);
        }
      } else if (existingPayment) {
        db.prepare('DELETE FROM customer_jama_account WHERE id = ?').run(existingPayment.id);
      }
    });
    updateTxn();
    return { success: true, order_id: orderId };
  }));

  ipcMain.handle('cusOrders:delete', wrap((data) => {
    // Support both string (order_id) and object { order_id, deletePayment }
    const order_id = typeof data === 'string' ? data : data.order_id;
    const deletePayment = typeof data === 'object' ? !!data.deletePayment : false;

    const txn = db.transaction(() => {
      db.prepare('DELETE FROM customer_order_items WHERE order_id = ?').run(order_id);
      // Conditionally delete linked Jama entry (payment associated with this order)
      if (deletePayment) {
        const paymentRemark = `Order ${order_id}`;
        db.prepare('DELETE FROM customer_jama_account WHERE jama_remark = ?').run(paymentRemark);
      }
      // Delete the order header
      const res = db.prepare('DELETE FROM customer_orders WHERE order_id = ?').run(order_id);

      return res.changes;
    });
    const changes = txn();
    return changes ? { success: true } : { error: 'Order not found' };
  }));

  // -----------------------
  // Invoices
  // -----------------------


  ipcMain.handle('invoices:create', wrap((data) => {
    const {
      customer_id, invoice_date, remark = '', packing = 0, freight = 0, riksha = 0,
      items, payment_amount = 0, payment_type = 'Cash', payment_date = null,
      invoice_time = null, is_private_note = 0, payment_due_days = 0,
      source_qs_id = null   // 2.8.0 "Convert Quick Sale to Invoice": the quick sale this invoice was made from
    } = data

    if (!customer_id || !invoice_date || !Array.isArray(items) || items.length === 0) {
      return { error: 'Missing required fields' }
    }

    const moneyError = validateInvoiceMoney({ items, packing, freight, riksha })
    if (moneyError) return { error: moneyError }
    // 2.8.0: a line is either a normal line (its product must exist) or an ad-hoc line (is_temporary: its own name / size / packing, never
    // added to the Price List — the Price List is not touched by this handler in any way)
    const lineCheck = checkInvoiceLines(items, productExists)
    if (lineCheck.error) return { error: lineCheck.error }
    const sourceQs = typeof source_qs_id === 'string' && source_qs_id.trim() ? source_qs_id.trim() : null
    // A-01: backend is authoritative — lines kept to 3 decimals, rounded ONCE to a whole rupee
    const { grandTotal } = calcInvoiceTotals({ items, packing, freight, riksha })

    const insertInvoiceItem = prepareInsertInvoiceItem()
    const createTxn = db.transaction(() => {
      db.prepare("UPDATE document_sequences SET last_number = last_number + 1 WHERE doc_type = 'invoice'").run()
      const seq = db.prepare("SELECT last_number FROM document_sequences WHERE doc_type = 'invoice'").get()
      const invoice_id = `E-${seq.last_number}`

      db.prepare(`
        INSERT INTO invoices
          (invoice_id, customer_id, invoice_date, remark, packing, freight, riksha,
           grand_total, invoice_time, is_private_note, status, payment_due_days)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_payment', ?)
      `).run(
        invoice_id, customer_id, invoice_date, remark, packing, freight, riksha,
        grandTotal, invoice_time, is_private_note ? 1 : 0, payment_due_days
      )

      for (let i = 0; i < items.length; i++) {
        const it = items[i], m = lineCheck.metas[i]
        insertInvoiceItem.run(invoice_id, it.product_code, it.quantity, it.selling_price, m.product_name, m.product_size, m.packing_type, m.is_temporary)
      }

      const publicRemark = is_private_note ? '' : remark
      db.prepare(`
        INSERT INTO customer_maal_account
          (customer_id, maal_date, maal_invoice_no, maal_amount, maal_remark)
        VALUES (?, ?, ?, ?, ?)
      `).run(customer_id, invoice_date, invoice_id, grandTotal, publicRemark)

      // Initial payment — creates a linked jama entry
      const paymentAmt = parseFloat(payment_amount) || 0
      if (paymentAmt > 0) {
        const payDate = payment_date || invoice_date
        db.prepare(`
          INSERT INTO customer_jama_account
            (customer_id, jama_date, jama_txn_type, jama_amount, jama_remark, linked_invoice_id)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          customer_id, payDate, payment_type, paymentAmt,
          `Invoice ${invoice_id}`, invoice_id
        )
      }

      // The quick sale this invoice was made from is deleted in the SAME transaction: if anything above fails it stays.
      // A quick sale that no longer exists is not an error (the invoice is still created).
      let qsDeleted = false
      if (sourceQs) {
        db.prepare('DELETE FROM quick_sale_items WHERE qs_id = ?').run(sourceQs)
        qsDeleted = db.prepare('DELETE FROM quick_sales WHERE qs_id = ?').run(sourceQs).changes > 0
      }

      return { invoice_id, qsDeleted }
    })

    const { invoice_id, qsDeleted } = createTxn()
    // Recalculate status after creation (handles initial payment)
    recalculateInvoiceStatus(invoice_id)
    return { success: true, invoice_id, qs_deleted: qsDeleted }
  }));



  // Hard delete invoice with all related data (invoice_items, customer_maal_account, optionally linked Jama entry)
  ipcMain.handle('invoices:delete', wrap((data) => {
    // Support both string (invoice_id) and object { invoice_id }
    const invoice_id = typeof data === 'string' ? data : data.invoice_id
    if (!invoice_id) return { error: 'Invoice ID is required' }

    // CHG-026: nothing is deleted unless the invoice exists; its ledger row is (number AND its own customer)
    const target = db.prepare('SELECT customer_id FROM invoices WHERE invoice_id = ?').get(invoice_id)
    if (!target) return { error: 'Invoice not found' }

    const deleteTxn = db.transaction(() => {
      // Step 1: Delete all invoice items
      db.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(invoice_id)

      // Step 2: Delete related maal entry (this customer's row only — another customer's manual
      // entry that happens to carry the same number is NOT touched)
      db.prepare('DELETE FROM customer_maal_account WHERE maal_invoice_no = ? AND customer_id = ?').run(invoice_id, target.customer_id)

      // Step 3: Delete ALL linked jama payment entries for this invoice
      db.prepare('DELETE FROM customer_jama_account WHERE linked_invoice_id = ?').run(invoice_id)

      // Step 4: Clear any overdue notification for this invoice
      db.prepare('DELETE FROM notifications WHERE reminder_key = ?')
        .run(`overdue_invoice_${invoice_id}`)

      // Step 5: Delete the invoice header
      const res = db.prepare('DELETE FROM invoices WHERE invoice_id = ?').run(invoice_id)

      return res.changes
    })

    const changes = deleteTxn()
    return changes ? { success: true } : { error: 'Invoice not found' }
  }));

  // ════════════════════════════════════════════════════════════════════════════
  // INVOICE PAYMENT HANDLERS
  // ════════════════════════════════════════════════════════════════════════════

  // Add a payment entry linked to an invoice
  ipcMain.handle('invoices:addPayment', wrap((data) => {
    const { invoice_id, customer_id, payment_amount, payment_type, payment_date, remark } = data

    if (!invoice_id || !customer_id || !payment_amount || !payment_date) {
      return { error: 'Missing required payment fields' }
    }

    const amt = parseFloat(payment_amount)
    if (isNaN(amt) || amt <= 0) return { error: 'Invalid payment amount' }

    // Verify invoice exists and belongs to this customer
    const invoice = db.prepare(
      'SELECT invoice_id FROM invoices WHERE invoice_id = ? AND customer_id = ?'
    ).get(invoice_id, customer_id)
    if (!invoice) return { error: 'Invoice not found' }

    db.prepare(`
      INSERT INTO customer_jama_account
        (customer_id, jama_date, jama_txn_type, jama_amount, jama_remark, linked_invoice_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      customer_id, payment_date, payment_type, amt,
      remark || `Invoice ${invoice_id}`,
      invoice_id
    )

    const newStatus = recalculateInvoiceStatus(invoice_id)
    return { success: true, new_status: newStatus }
  }))

  // Update a specific payment entry
  ipcMain.handle('invoices:updatePayment', wrap((data) => {
    const { payment_id, invoice_id, payment_amount, payment_type, payment_date, remark } = data

    if (!payment_id || !invoice_id) return { error: 'Missing payment_id or invoice_id' }

    const amt = parseFloat(payment_amount)
    if (isNaN(amt) || amt <= 0) return { error: 'Invalid payment amount' }

    const existing = db.prepare(
      'SELECT id, linked_invoice_id FROM customer_jama_account WHERE id = ?'
    ).get(payment_id)

    if (!existing) return { error: 'Payment not found' }
    if (existing.linked_invoice_id !== invoice_id) return { error: 'Payment does not belong to this invoice' }

    db.prepare(`
      UPDATE customer_jama_account
      SET jama_date = ?, jama_txn_type = ?, jama_amount = ?, jama_remark = ?
      WHERE id = ?
    `).run(payment_date, payment_type, amt, remark || `Invoice ${invoice_id}`, payment_id)

    const newStatus = recalculateInvoiceStatus(invoice_id)
    return { success: true, new_status: newStatus }
  }))

  // Delete a specific payment entry
  ipcMain.handle('invoices:deletePayment', wrap((data) => {
    const { payment_id, invoice_id } = data

    if (!payment_id || !invoice_id) return { error: 'Missing payment_id or invoice_id' }

    const existing = db.prepare(
      'SELECT id, linked_invoice_id FROM customer_jama_account WHERE id = ?'
    ).get(payment_id)

    if (!existing) return { error: 'Payment not found' }
    if (existing.linked_invoice_id !== invoice_id) return { error: 'Payment does not belong to this invoice' }

    db.prepare('DELETE FROM customer_jama_account WHERE id = ?').run(payment_id)

    const newStatus = recalculateInvoiceStatus(invoice_id)
    return { success: true, new_status: newStatus }
  }))

  // Fetch unpaid/partially paid invoices for a customer (for AddAccountEntry dropdown)
  ipcMain.handle('invoices:getUnpaidByCustomer', wrap((customer_id) => {
    if (!customer_id) return []
    return db.prepare(`
      SELECT invoice_id, invoice_date, grand_total, status,
             COALESCE(
               (SELECT SUM(jama_amount) FROM customer_jama_account
                WHERE linked_invoice_id = invoices.invoice_id),
               0
             ) AS total_paid
      FROM invoices
      WHERE customer_id = ?
      AND status IN ('awaiting_payment', 'partially_paid', 'overdue')
      ORDER BY invoice_date DESC
    `).all(customer_id)
  }))

  // (The old bulk handler 'invoices:refreshOverdueStatuses' was removed in 2.7.0: nothing called it and its rules differed from
  //  computeInvoiceStatus. The daily overdue job lives in main.cjs; per-invoice status always goes through recalculateInvoiceStatus.)

  // ════════════════════════════════════════════════════════════════════════════

  // -----------------------
  // Quick Sales
  // -----------------------

  // Preview next quick sale id (does not consume)
  ipcMain.handle('quickSales:getNextId', wrap(() => {
    const seq = db.prepare("SELECT last_number FROM document_sequences WHERE doc_type = 'quick_sale'").get();
    return { next_id: `QS-${(seq.last_number || 0) + 1}` };
  }));

  // Create quick sale (consumes sequence or reusable)
  ipcMain.handle('quickSales:create', wrap((data) => {
    const { qs_date, remark = '', items, qs_time = null, is_private_note = 0 } = data;
    if (!qs_date || !Array.isArray(items) || items.length === 0) return { error: 'Missing required fields' };
    const cust = cleanCustomerDetails(data);   // optional name / mobile / address (2.8.0): trimmed and length-capped here

    const moneyError = validateInvoiceMoney({ items }, { requireProduct: false });
    if (moneyError) return { error: moneyError };
    // CHG-011: same rule as invoices — lines exact to 3 decimals, ONE rounding to a whole rupee (backend decides)
    const { grandTotal: roundedTotal } = calcInvoiceTotals({ items });

    const insertItemStmt = db.prepare('INSERT INTO quick_sale_items (qs_id, product_code, product_name, product_size, packing_type, quantity, selling_price, is_temporary) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');

    const createTxn = db.transaction(() => {
      // Always increment sequence
      db.prepare("UPDATE document_sequences SET last_number = last_number + 1 WHERE doc_type = 'quick_sale'").run();
      const seq = db.prepare("SELECT last_number FROM document_sequences WHERE doc_type = 'quick_sale'").get();
      const num = seq.last_number;
      const qs_id = `QS-${num}`;

      db.prepare('INSERT INTO quick_sales (qs_id, qs_date, total, remark, qs_time, is_private_note, customer_name, customer_mobile, customer_address) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(qs_id, qs_date, roundedTotal, remark, qs_time, is_private_note ? 1 : 0, cust.customer_name, cust.customer_mobile, cust.customer_address);

      for (const it of items) {
        insertItemStmt.run(
          qs_id,
          it.product_code || null,
          it.product_name || '',
          it.product_size || '',
          it.packing_type || '',
          it.quantity,
          it.selling_price,
          it.is_temporary ? 1 : 0
        );
      }

      return qs_id;
    });

    const qs_id = createTxn();
    return { success: true, qs_id };
  }));

  // List quick sales with basic totals
  ipcMain.handle('quickSales:getAll', wrap(() => {
    const rows = db.prepare(`
      SELECT qs_id, qs_date, total, remark, customer_name, customer_mobile, customer_address
      FROM quick_sales
      ORDER BY qs_date DESC, qs_id DESC
    `).all();
    return rows;
  }));

  // Get single quick sale (header + items)
  ipcMain.handle('quickSales:get', wrap((qs_id) => {
    const header = db.prepare('SELECT * FROM quick_sales WHERE qs_id = ?').get(qs_id);
    if (!header) return { success: false, error: 'Quick sale not found' };
    const items = db.prepare(`
      SELECT qi.*, p.name AS resolved_name, p.size AS resolved_size, p.packing_type AS resolved_packing_type
      FROM quick_sale_items qi
      LEFT JOIN products p ON p.code = qi.product_code AND qi.is_temporary = 0
      WHERE qi.qs_id = ?
    `).all(qs_id);
    return { ...header, items };
  }));

  // Update quick sale (header + items)
  ipcMain.handle('quickSales:update', wrap((data) => {
    const { qs_id, qs_date, remark = '', items, qs_time = null, is_private_note = 0 } = data;
    if (!qs_id || !qs_date || !Array.isArray(items) || items.length === 0) return { error: 'Missing required fields' };
    const cust = cleanCustomerDetails(data, { keepMissing: true });   // a field that is not sent keeps its stored value

    const moneyError = validateInvoiceMoney({ items }, { requireProduct: false });
    if (moneyError) return { error: moneyError };
    const { grandTotal: roundedTotal } = calcInvoiceTotals({ items });

    const updateTxn = db.transaction(() => {
      const res = db.prepare(`UPDATE quick_sales SET qs_date = ?, total = ?, remark = ?, qs_time = ?, is_private_note = ?,
          customer_name = COALESCE(?, customer_name), customer_mobile = COALESCE(?, customer_mobile), customer_address = COALESCE(?, customer_address)
        WHERE qs_id = ?`)
        .run(qs_date, roundedTotal, remark, qs_time, is_private_note ? 1 : 0, cust.customer_name, cust.customer_mobile, cust.customer_address, qs_id);

      if (!res.changes) return 0;

      db.prepare('DELETE FROM quick_sale_items WHERE qs_id = ?').run(qs_id);
      const insertItemStmt = db.prepare('INSERT INTO quick_sale_items (qs_id, product_code, product_name, product_size, packing_type, quantity, selling_price, is_temporary) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      for (const it of items) {
        insertItemStmt.run(
          qs_id,
          it.product_code || null,
          it.product_name || '',
          it.product_size || '',
          it.packing_type || '',
          it.quantity,
          it.selling_price,
          it.is_temporary ? 1 : 0
        );
      }
      return 1;
    });

    const changed = updateTxn();
    return changed ? { success: true } : { error: 'Quick sale not found' };
  }));

  // Delete quick sale (hard delete items + header)
  ipcMain.handle('quickSales:delete', wrap((qs_id) => {
    if (!qs_id) return { error: 'QS id required' };
    const deleteTxn = db.transaction(() => {
      db.prepare('DELETE FROM quick_sale_items WHERE qs_id = ?').run(qs_id);
      const res = db.prepare('DELETE FROM quick_sales WHERE qs_id = ?').run(qs_id);
      return res.changes;
    });

    const changes = deleteTxn();
    return changes ? { success: true } : { error: 'Quick sale not found' };
  }));


  // -----------------------
  // Customer Maal (simple invoice entries)
  // -----------------------
  // CHG-026: manual ledger entries are addressed by their ROW ID (+ customer). A number is not unique
  // ("123" is used by 9 different customers on the real data), so it can never identify an entry.
  const asRowId = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
  // spaces, hyphens and underscores are ignored, so "E-37", "E -37" and "e    37" are the same number
  const normaliseLedgerNo = (s) => String(s ?? '').toUpperCase().replace(/[\s_-]+/g, '');
  // A manual entry may not carry the number of an existing invoice (any customer), also typed as "E -37" / "e 37".
  const invoiceUsingNumber = (no) => {
    const n = normaliseLedgerNo(no);
    if (!n) return null;
    return db.prepare("SELECT invoice_id FROM invoices WHERE REPLACE(REPLACE(REPLACE(UPPER(invoice_id), ' ', ''), '-', ''), '_', '') = ?").get(n)?.invoice_id || null;
  };
  // true when this ledger row is the own row of an invoice of the same customer (immutable: edit the invoice instead)
  const isInvoiceOwnRow = (row) => !!db.prepare('SELECT 1 FROM invoices WHERE invoice_id = ? AND customer_id = ?').get(row.maal_invoice_no, row.customer_id);

  // R-06: a typed number that a FUTURE invoice will get (E-<next>, AGS-I-<next> …) is reserved: it would later collide with that invoice
  const reservedFutureNumber = (no) => {
    const m = /^(E|AGSI)(\d+)$/.exec(normaliseLedgerNo(no));
    if (!m) return false;
    const counter = db.prepare("SELECT last_number AS n FROM document_sequences WHERE doc_type = 'invoice'").get()?.n || 0;
    return Number(m[2]) > counter;
  };

  ipcMain.handle('customers:maalGet', wrap((payload) => {
    const id = asRowId(payload && typeof payload === 'object' ? payload.id : payload);
    const customer_id = payload && typeof payload === 'object' ? payload.customer_id : null;
    if (!id) return { error: 'Entry not found' };
    const row = db.prepare(`SELECT id,
                                    customer_id,
                                    maal_date       AS date,
                                    maal_invoice_no AS invoice_number,
                                    maal_amount     AS amount,
                                    maal_remark     AS remark
                              FROM customer_maal_account
                              WHERE id = ? AND (? IS NULL OR customer_id = ?)`).get(id, customer_id ?? null, customer_id ?? null);
    return row || { error: 'Entry not found' };
  }));

  ipcMain.handle('customers:maalCreate', wrap((data) => {
    const { customer_id, invoice_number, date, amount, remark } = data;
    if (!customer_id || !date || amount == null) {
      return { error: 'Missing required fields' };
    }
    let newInvoiceId = typeof invoice_number === 'string' ? invoice_number.trim() : invoice_number;
    const clash = invoiceUsingNumber(newInvoiceId);
    if (clash) return { error: `The number "${newInvoiceId}" belongs to invoice ${clash}. Use another number, or leave it empty.` };
    if (reservedFutureNumber(newInvoiceId)) return { error: `The number "${newInvoiceId}" is reserved for a future invoice. Use another number, or leave it empty.` };
    if (!newInvoiceId) {
      db.prepare("UPDATE document_sequences SET last_number = last_number + 1 WHERE doc_type = 'invoice'").run();
      const seq = db.prepare("SELECT last_number FROM document_sequences WHERE doc_type = 'invoice'").get();
      newInvoiceId = `E-${seq.last_number}`;
    }
    db.prepare(`INSERT INTO customer_maal_account (customer_id, maal_date, maal_invoice_no, maal_amount, maal_remark)
                  VALUES (?, ?, ?, ?, ?)`)
      .run(customer_id, date, newInvoiceId, amount, remark || '');
    return {
      invoice_id: newInvoiceId,
      customer_id,
      invoice_date: date,
      grand_total: amount,
      remark: remark || ''
    };
  }));

  ipcMain.handle('customers:maalUpdate', wrap((data) => {
    const { id, customer_id, date, amount, remark, invoice_number } = data || {};
    const rowId = asRowId(id);
    if (!rowId || !date || amount == null) {
      return { error: 'Missing required fields' };
    }
    const row = db.prepare('SELECT id, customer_id, maal_invoice_no FROM customer_maal_account WHERE id = ?').get(rowId);
    if (!row || (customer_id && row.customer_id !== customer_id)) return { error: 'Entry not found' };
    // Linked-entry protection: an invoice's own ledger row is changed only through the invoice
    if (isInvoiceOwnRow(row)) {
      return { success: false, error: 'This entry belongs to an invoice. Edit the invoice instead.' };
    }
    // The number only needs checking when it is being changed
    let newNumber = row.maal_invoice_no;
    if (invoice_number !== undefined && normaliseLedgerNo(invoice_number) !== normaliseLedgerNo(row.maal_invoice_no)) {
      const clash = invoiceUsingNumber(invoice_number);
      if (clash) return { error: `The number "${invoice_number}" belongs to invoice ${clash}. Use another number.` };
      if (reservedFutureNumber(invoice_number)) return { error: `The number "${invoice_number}" is reserved for a future invoice. Use another number.` };
      newNumber = String(invoice_number).trim();
    }
    const res = db.prepare(`UPDATE customer_maal_account
                              SET maal_date = ?, maal_invoice_no = ?, maal_amount = ?, maal_remark = ?
                            WHERE id = ?`)
      .run(date, newNumber, amount, remark || '', rowId);
    return res.changes ? { success: true } : { error: 'Entry not found' };
  }));

  ipcMain.handle('customers:maalDelete', wrap((payload) => {
    const rowId = asRowId(payload && typeof payload === 'object' ? payload.id : payload);
    const customer_id = payload && typeof payload === 'object' ? payload.customer_id : null;
    if (!rowId) return { error: 'Entry not found' };
    const row = db.prepare('SELECT id, customer_id, maal_invoice_no FROM customer_maal_account WHERE id = ?').get(rowId);
    if (!row || (customer_id && row.customer_id !== customer_id)) return { error: 'Entry not found' };
    // Guard: an invoice's own ledger row can only go with its invoice
    if (isInvoiceOwnRow(row)) {
      return { success: false, error: 'Cannot delete: this entry is linked to an invoice. Delete the invoice instead.' };
    }
    // Exactly this one row. (The old code also deleted invoice_items by number — manual entries have none,
    // and a number clash would have removed another customer's invoice lines.)
    const res = db.prepare('DELETE FROM customer_maal_account WHERE id = ?').run(rowId);
    return res.changes ? { success: true } : { error: 'Entry not found' };
  }));

  // -----------------------
  // Customer Jama (payment) Transactions
  // -----------------------
  ipcMain.handle('customers:txnGet', wrap((txn_id) => {
    const row = db.prepare(`SELECT id AS transaction_id,
                                    customer_id,
                                    jama_date   AS date,
                                    jama_txn_type AS txn_type,
                                    jama_amount AS amount,
                                    jama_remark AS remark
                                FROM customer_jama_account
                              WHERE id = ?`).get(txn_id);
    return row || { error: 'Transaction not found' };
  }));

  ipcMain.handle('customers:txnCreate', wrap((data) => {
    const { customer_id, date, txn_type, amount, remark, linked_invoice_id = null } = data;
    if (!customer_id || !date || !txn_type || amount == null) {
      return { error: 'Missing required fields' };
    }
    // R-02: a payment can only be linked to an invoice of the SAME customer (invoices:addPayment already checked this)
    if (linked_invoice_id && !db.prepare('SELECT 1 FROM invoices WHERE invoice_id = ? AND customer_id = ?').get(linked_invoice_id, customer_id)) {
      return { error: 'That invoice does not belong to this customer' };
    }
    const info = db.prepare(`INSERT INTO customer_jama_account (customer_id, jama_date, jama_txn_type, jama_amount, jama_remark, linked_invoice_id)
                              VALUES (?, ?, ?, ?, ?, ?)`)
      .run(customer_id, date, txn_type, amount, remark || '', linked_invoice_id);

    // Recalculate invoice status if linked
    if (linked_invoice_id) {
      recalculateInvoiceStatus(linked_invoice_id)
    }

    return {
      transaction_id: info.lastInsertRowid,
      customer_id,
      date,
      txn_type,
      amount,
      remark: remark || ''
    };
  }));

  ipcMain.handle('customers:txnUpdate', wrap((data) => {
    const { id, customer_id, date, txn_type, amount, remark } = data || {};
    const rowId = asRowId(id);
    if (!rowId || !date || !txn_type || amount == null) {
      return { error: 'Missing required fields' };
    }
    // R-03: scoped to the customer, and an invoice-linked payment / an order advance is changed only where it belongs
    const current = db.prepare('SELECT customer_id, jama_remark, linked_invoice_id FROM customer_jama_account WHERE id = ?').get(rowId);
    if (!current || (customer_id && current.customer_id !== customer_id)) return { error: 'Transaction not found' };
    if (current.linked_invoice_id && db.prepare('SELECT 1 FROM invoices WHERE invoice_id = ?').get(current.linked_invoice_id)) {
      return { success: false, error: 'This payment belongs to an invoice. Edit it on the invoice.' };
    }
    if (!current.linked_invoice_id && current.jama_remark && current.jama_remark.startsWith('Order ')
        && db.prepare('SELECT 1 FROM customer_orders WHERE order_id = ?').get(current.jama_remark.replace('Order ', ''))) {
      return { success: false, error: 'This payment belongs to an order. Edit it on the order.' };
    }
    const res = db.prepare(`UPDATE customer_jama_account
                              SET jama_date = ?, jama_txn_type = ?, jama_amount = ?, jama_remark = ?
                            WHERE id = ?`).run(date, txn_type, amount, remark || '', rowId);
    // Recalculate linked invoice status if any
    const updated = db.prepare(
      'SELECT linked_invoice_id FROM customer_jama_account WHERE id = ?'
    ).get(id)
    if (updated?.linked_invoice_id) {
      recalculateInvoiceStatus(updated.linked_invoice_id)
    }

    return res.changes ? { success: true } : { error: 'Transaction not found' };
  }));

  ipcMain.handle('customers:txnDelete', wrap((id) => {
    // Get linked info before deleting
    const row = db.prepare('SELECT jama_remark, linked_invoice_id FROM customer_jama_account WHERE id = ?').get(id);
    if (row) {
      // Guard: block deletion if linked invoice or order still exists
      if (row.linked_invoice_id) {
        const invoiceExists = db.prepare('SELECT 1 FROM invoices WHERE invoice_id = ?').get(row.linked_invoice_id);
        if (invoiceExists) {
          return { success: false, error: 'Cannot delete: this payment is linked to an existing invoice. Delete the invoice first.' };
        }
      } else if (row.jama_remark && row.jama_remark.startsWith('Order ')) {
        const orderId = row.jama_remark.replace('Order ', '');
        const orderExists = db.prepare('SELECT 1 FROM customer_orders WHERE order_id = ?').get(orderId);
        if (orderExists) {
          return { success: false, error: 'Cannot delete: this payment is linked to an existing order. Delete the order first.' };
        }
      }
    }

    const linkedInvoiceId = row?.linked_invoice_id
    const res = db.prepare('DELETE FROM customer_jama_account WHERE id = ?').run(id);

    // Recalculate linked invoice status after delete
    if (linkedInvoiceId) {
      recalculateInvoiceStatus(linkedInvoiceId)
    }

    return res.changes ? { success: true } : { error: 'Transaction not found' };
  }));


  // -----------------------
  // Supplier Orders
  // -----------------------
  ipcMain.handle('supOrders:getNextId', wrap(() => {
    // Preview next ID (sequence only)
    const seq = db.prepare("SELECT last_number FROM document_sequences WHERE doc_type = 'supplier_order'").get();
    return { next_id: `O-S-${(seq ? seq.last_number : 0) + 1}` };
  }));

  ipcMain.handle('supOrders:getAll', wrap(() => {
    const rows = db.prepare(`
        SELECT o.order_id,
              o.status,
              o.supplier_id,
              s.name        AS supplier_name,
              o.order_date,
              o.remark,
              COUNT(oi.id) AS item_count,
              IFNULL(SUM(oi.quantity), 0) AS total_quantity
          FROM supplier_orders o
          LEFT JOIN suppliers s ON s.supplier_id = o.supplier_id
          LEFT JOIN supplier_order_items oi ON oi.order_id = o.order_id
        GROUP BY o.order_id
        ORDER BY o.order_date DESC, o.order_id DESC
      `).all();
    return rows;
  }));

  ipcMain.handle('supOrders:create', wrap((data) => {
    const { supplier_id, order_date, remark = '', status = 'Placed', items,
      payment_amount = 0, payment_type = 'Cash', payment_date = null } = data;
    if (!supplier_id || !order_date || !Array.isArray(items) || items.length === 0) {
      return { error: 'Missing required fields' };
    }
    const orderMoneyError = validateOrderMoney(items, 'cost_price', payment_amount);
    if (orderMoneyError) return { error: orderMoneyError };

    const ensureProduct = db.prepare('INSERT OR IGNORE INTO products (code, name) VALUES (?, ?)');
    const createTxn = db.transaction(() => {
      // Generate order ID: always increment sequence
      db.prepare("UPDATE document_sequences SET last_number = last_number + 1 WHERE doc_type = 'supplier_order'").run();
      const seq = db.prepare("SELECT last_number FROM document_sequences WHERE doc_type = 'supplier_order'").get();
      const orderNum = seq.last_number;
      const newOrderId = `O-S-${orderNum}`;

      db.prepare('INSERT INTO supplier_orders (order_id, supplier_id, order_date, remark, status) VALUES (?, ?, ?, ?, ?)')
        .run(newOrderId, supplier_id, order_date, remark, status);

      const insertItem = db.prepare('INSERT INTO supplier_order_items (order_id, product_code, product_name, product_size, packing_type, quantity, cost_price, item_remark, is_temporary) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const it of items) {
        if (it.product_code && !it.is_temporary) {
          ensureProduct.run(it.product_code, it.product_code);
        }
        insertItem.run(
          newOrderId,
          it.product_code || null,
          it.product_name || '',
          it.product_size || '',
          it.packing_type || '',
          it.quantity,
          it.cost_price != null && it.cost_price !== '' ? parseFloat(it.cost_price) : null,
          it.item_remark || '',
          it.is_temporary ? 1 : 0
        );
      }

      const paymentAmt = parseFloat(payment_amount) || 0;
      if (paymentAmt > 0) {
        const payDate = payment_date || order_date;
        const paymentRemark = `Order ${newOrderId}`;
        db.prepare(`INSERT INTO supplier_jama_account (supplier_id, jama_date, jama_txn_type, jama_amount, jama_remark)
                      VALUES (?, ?, ?, ?, ?)`)
          .run(supplier_id, payDate, payment_type, paymentAmt, paymentRemark);
      }

      return newOrderId;
    });
    const newOrderId = createTxn();
    return { success: true, order_id: newOrderId };
  }));

  ipcMain.handle('supOrders:get', wrap((order_id) => {
    const header = db.prepare('SELECT * FROM supplier_orders WHERE order_id = ?').get(order_id);
    if (!header) return { error: 'Order not found' };
    const items = db.prepare(`
      SELECT oi.*, p.name AS resolved_name, p.size AS resolved_size, p.packing_type AS resolved_packing_type
      FROM supplier_order_items oi
      LEFT JOIN products p ON p.code = oi.product_code AND oi.is_temporary = 0
      WHERE oi.order_id = ?
    `).all(order_id);

    const paymentRemark = `Order ${order_id}`;
    const linkedPayment = db.prepare(
      `SELECT id, jama_date AS payment_date, jama_txn_type AS payment_type, jama_amount AS payment_amount
        FROM supplier_jama_account 
        WHERE jama_remark = ?`
    ).get(paymentRemark);

    return {
      ...header,
      items,
      payment_amount: linkedPayment ? linkedPayment.payment_amount : 0,
      payment_type: linkedPayment ? linkedPayment.payment_type : 'Cash',
      payment_date: linkedPayment ? linkedPayment.payment_date : null,
      payment_id: linkedPayment ? linkedPayment.id : null
    };
  }));

  ipcMain.handle('supOrders:update', wrap((data) => {
    const { id, order_id, supplier_id, order_date, remark = '', status = 'Placed', items,
      payment_amount = 0, payment_type = 'Cash', payment_date = null } = data;
    const orderId = id || order_id;
    if (!orderId || !supplier_id || !order_date || !Array.isArray(items) || items.length === 0) {
      return { error: 'Missing required fields' };
    }
    const orderMoneyError = validateOrderMoney(items, 'cost_price', payment_amount);
    if (orderMoneyError) return { error: orderMoneyError };
    const updateTxn = db.transaction(() => {
      db.prepare('UPDATE supplier_orders SET supplier_id = ?, order_date = ?, remark = ?, status = ? WHERE order_id = ?')
        .run(supplier_id, order_date, remark, status, orderId);
      db.prepare('DELETE FROM supplier_order_items WHERE order_id = ?').run(orderId);
      const insertItem = db.prepare('INSERT INTO supplier_order_items (order_id, product_code, product_name, product_size, packing_type, quantity, cost_price, item_remark, is_temporary) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      const ensureProduct = db.prepare('INSERT OR IGNORE INTO products (code, name) VALUES (?, ?)');
      for (const it of items) {
        if (it.product_code && !it.is_temporary) {
          ensureProduct.run(it.product_code, it.product_code);
        }
        insertItem.run(
          orderId,
          it.product_code || null,
          it.product_name || '',
          it.product_size || '',
          it.packing_type || '',
          it.quantity,
          it.cost_price != null && it.cost_price !== '' ? parseFloat(it.cost_price) : null,
          it.item_remark || '',
          it.is_temporary ? 1 : 0
        );
      }

      const paymentRemark = `Order ${orderId}`;
      const existingPayment = db.prepare(
        `SELECT id FROM supplier_jama_account WHERE jama_remark = ?`
      ).get(paymentRemark);

      const paymentAmt = parseFloat(payment_amount) || 0;
      if (paymentAmt > 0) {
        const payDate = payment_date || order_date;
        if (existingPayment) {
          db.prepare(`UPDATE supplier_jama_account SET supplier_id = ?, jama_date = ?, jama_txn_type = ?, jama_amount = ? WHERE id = ?`)
            .run(supplier_id, payDate, payment_type, paymentAmt, existingPayment.id);
        } else {
          db.prepare(`INSERT INTO supplier_jama_account (supplier_id, jama_date, jama_txn_type, jama_amount, jama_remark)
                        VALUES (?, ?, ?, ?, ?)`)
            .run(supplier_id, payDate, payment_type, paymentAmt, paymentRemark);
        }
      } else if (existingPayment) {
        db.prepare('DELETE FROM supplier_jama_account WHERE id = ?').run(existingPayment.id);
      }
    });
    updateTxn();
    return { success: true, order_id: orderId };
  }));

  ipcMain.handle('supOrders:delete', wrap((data) => {
    // Support both string (order_id) and object { order_id, deletePayment }
    const order_id = typeof data === 'string' ? data : data.order_id;
    const deletePayment = typeof data === 'object' ? !!data.deletePayment : false;

    const txn = db.transaction(() => {
      db.prepare('DELETE FROM supplier_order_items WHERE order_id = ?').run(order_id);
      // Conditionally delete linked Jama entry (payment associated with this order)
      if (deletePayment) {
        const paymentRemark = `Order ${order_id}`;
        db.prepare('DELETE FROM supplier_jama_account WHERE jama_remark = ?').run(paymentRemark);
      }
      // Delete the order header
      const res = db.prepare('DELETE FROM supplier_orders WHERE order_id = ?').run(order_id);

      return res.changes;
    });
    const changes = txn();
    return changes ? { success: true } : { error: 'Order not found' };
  }));

  // -----------------------
  // Suppliers CRUD
  // -----------------------
  ipcMain.handle('suppliers:create', wrap((sup) => {
    const { supplier_id, name, address, mobile } = sup;
    db.prepare('INSERT INTO suppliers (supplier_id, name, address, mobile) VALUES (?, ?, ?, ?)')
      .run(supplier_id, name, address, mobile);
    return { success: true };
  }));

  ipcMain.handle('suppliers:getAll', wrap((payload = {}) => {
    const { page, limit, search } = payload;
    let query = 'SELECT * FROM suppliers';
    let countQuery = 'SELECT COUNT(*) as count FROM suppliers';
    const params = [];

    if (search) {
      query += ' WHERE name LIKE ? OR supplier_id LIKE ?';
      countQuery += ' WHERE name LIKE ? OR supplier_id LIKE ?';
      params.push(`%${search}%`, `%${search}%`);
    }

    if (limit) {
      const offset = (page ? Math.max(page - 1, 0) : 0) * limit;
      query += ' LIMIT ? OFFSET ?';
      const rows = db.prepare(query).all(...params, limit, offset);
      const total = db.prepare(countQuery).get(...params).count;
      return { data: rows.map(r => ({ ...r })), total, page: page || 1, limit };
    }
    
    return db.prepare(query).all(...params);
  }));

  ipcMain.handle('suppliers:get', wrap((supplier_id) => {
    const row = db.prepare('SELECT * FROM suppliers WHERE supplier_id = ?').get(supplier_id);
    return row || { error: 'Supplier not found' };
  }));

  ipcMain.handle('suppliers:update', wrap((sup) => {
    const { supplier_id, name, address, mobile, reminder_enabled, reminder_days } = sup;
    // A-06: the reminder fields are changed ONLY when they are sent
    const re = reminder_enabled === undefined || reminder_enabled === null ? null : (reminder_enabled ? 1 : 0);
    const rd = reminder_days === undefined || reminder_days === null ? null : (Number(reminder_days) || 0);
    const res = db.prepare(`UPDATE suppliers SET name = ?, address = ?, mobile = ?,
                              reminder_enabled = CASE WHEN ? IS NULL THEN reminder_enabled ELSE ? END,
                              reminder_days    = CASE WHEN ? IS NULL THEN reminder_days ELSE ? END
                            WHERE supplier_id = ?`)
      .run(name, address, mobile, re, re, rd, rd, supplier_id);
    return res.changes ? { success: true } : { error: 'Supplier not found' };
  }));

  ipcMain.handle('suppliers:checkDependencies', wrap((supplier_id) => {
    if (!supplier_id) return { error: 'Supplier ID is required' };
    const maalCount = db.prepare('SELECT COUNT(*) AS cnt FROM supplier_maal_account WHERE supplier_id = ?').get(supplier_id).cnt;
    const jamaCount = db.prepare('SELECT COUNT(*) AS cnt FROM supplier_jama_account WHERE supplier_id = ?').get(supplier_id).cnt;
    const orderCount = db.prepare('SELECT COUNT(*) AS cnt FROM supplier_orders WHERE supplier_id = ?').get(supplier_id).cnt;
    return { maalCount, jamaCount, orderCount, hasDependencies: maalCount > 0 || jamaCount > 0 || orderCount > 0 };
  }));

  ipcMain.handle('suppliers:delete', wrap((supplier_id) => {
    const res = db.prepare('DELETE FROM suppliers WHERE supplier_id = ?').run(supplier_id);
    return res.changes ? { success: true } : { error: 'Supplier not found' };
  }));

  // Bulk delete filtered maal + jama entries for a supplier
  ipcMain.handle('suppliers:bulkDeleteEntries', wrap((data) => {
    // CHG-026b: row ids only, and only rows of THIS supplier. (The old "delete by bill number" path removed the
    // rows of EVERY supplier that used the same number.)
    const { supplier_id, maalIds = [], jamaIds = [] } = data || {};
    // maalIds: array of supplier_maal_account.id values; jamaIds: array of supplier_jama_account.id values
    if (!supplier_id) return { error: 'Supplier ID is required' };
    const run = db.transaction(() => {
      let count = 0;
      for (const id of maalIds) {
        const rid = asRowId(id); if (!rid) continue;
        count += db.prepare('DELETE FROM supplier_maal_account WHERE id = ? AND supplier_id = ?').run(rid, supplier_id).changes;
      }
      for (const id of jamaIds) {
        const rid = asRowId(id); if (!rid) continue;
        count += db.prepare('DELETE FROM supplier_jama_account WHERE id = ? AND supplier_id = ?').run(rid, supplier_id).changes;
      }
      return count;
    });
    const deleted = run();
    return { success: true, deletedCount: deleted };
  }));

  // Aliases expected by renderer ------------------------------------
  ipcMain.handle('suppliersMaal:getBySupplier', wrap((supplier_id) => {
    // delegate to existing query
    const rows = db.prepare(`SELECT id, maal_date, maal_invoice_no, maal_amount, maal_remark FROM supplier_maal_account WHERE supplier_id = ? ORDER BY maal_date DESC, id DESC`).all(supplier_id);
    return rows;
  }));

  // --- Suppliers Maal aliases (create/update/delete) ------------
  ipcMain.handle('suppliersMaal:create', wrap((data) => {
    // reuse suppliers:maalCreate logic
    const { supplier_id, invoice_number, date, amount, remark } = data;
    const info = db.prepare(`INSERT INTO supplier_maal_account (supplier_id, maal_date, maal_invoice_no, maal_amount, maal_remark) VALUES (?, ?, ?, ?, ?)`)
      .run(supplier_id, date, invoice_number || null, amount, remark || '');
    return { id: info.lastInsertRowid, supplier_id, date, invoice_number, amount, remark };
  }));


  ipcMain.handle('suppliersMaal:update', wrap((data) => {
    // CHG-026b: row id (+ the supplier when the screen sends it: a row of another supplier is never changed)
    const { id, supplier_id, date, invoice_number, amount, remark } = data || {};
    const rid = asRowId(id);
    if (!rid) return { error: 'Maal entry not found' };
    const res = db.prepare(`UPDATE supplier_maal_account SET maal_date = ?, maal_invoice_no = ?, maal_amount = ?, maal_remark = ? WHERE id = ? AND (? IS NULL OR supplier_id = ?)`)
      .run(date, invoice_number || '', amount, remark || '', rid, supplier_id ?? null, supplier_id ?? null);
    return res.changes ? { success: true } : { error: 'Maal entry not found' };
  }));

  ipcMain.handle('suppliersMaal:delete', wrap((payload) => {
    // CHG-026b: payload = { id, supplier_id } (a bare row id is still accepted); never a bill number
    const rid = asRowId(payload && typeof payload === 'object' ? payload.id : payload);
    const supplier_id = payload && typeof payload === 'object' ? payload.supplier_id : null;
    if (!rid) return { error: 'Maal entry not found' };
    // Guard rail (owner request): when the screen sends the entry's bill number, the row is deleted only if its id AND its
    // bill number both match — one of two entries that share a number can never take the other with it, and a stale row is refused.
    const hasNo = payload && typeof payload === 'object' && payload.invoice_number !== undefined && payload.invoice_number !== null;
    const no = hasNo ? String(payload.invoice_number).trim() : null;
    if (hasNo) {
      const cur = db.prepare('SELECT maal_invoice_no AS n, supplier_id AS s FROM supplier_maal_account WHERE id = ?').get(rid);
      if (cur && (supplier_id == null || cur.s === supplier_id) && String(cur.n ?? '').trim() !== no) {
        return { error: 'This entry no longer matches its bill number. Refresh the page and try again.' };
      }
    }
    const res = db.prepare('DELETE FROM supplier_maal_account WHERE id = ? AND (? IS NULL OR supplier_id = ?) AND (? IS NULL OR TRIM(COALESCE(maal_invoice_no, \'\')) = ?)')
      .run(rid, supplier_id ?? null, supplier_id ?? null, no, no);
    return res.changes ? { success: true } : { error: 'Maal entry not found' };
  }));

  // --- Supplier Transactions aliases (create/update/delete) ----
  ipcMain.handle('supplierTransactions:create', wrap((data) => {
    const { supplier_id, date, txn_type, amount, remark } = data;
    const info = db.prepare(`INSERT INTO supplier_jama_account (supplier_id, jama_date, jama_txn_type, jama_amount, jama_remark) VALUES (?, ?, ?, ?, ?)`)
      .run(supplier_id, date, txn_type, amount, remark || '');
    return { transaction_id: info.lastInsertRowid, supplier_id, date, txn_type, amount, remark };
  }));


  ipcMain.handle('supplierTransactions:update', wrap((data) => {
    const { id, supplier_id, date, txn_type, amount, remark } = data || {};
    const rid = asRowId(id);
    if (!rid) return { error: 'Transaction not found' };
    const res = db.prepare(`UPDATE supplier_jama_account SET jama_date = ?, jama_txn_type = ?, jama_amount = ?, jama_remark = ? WHERE id = ? AND (? IS NULL OR supplier_id = ?)`)
      .run(date, txn_type, amount, remark || '', rid, supplier_id ?? null, supplier_id ?? null);
    return res.changes ? { success: true } : { error: 'Transaction not found' };
  }));

  ipcMain.handle('supplierTransactions:delete', wrap((payload) => {
    const rid = asRowId(payload && typeof payload === 'object' ? payload.id : payload);
    const supplier_id = payload && typeof payload === 'object' ? payload.supplier_id : null;
    if (!rid) return { error: 'Transaction not found' };
    // Guard rail: a payment has no number, so when the screen sends the payment type the row is deleted only if id AND type match
    const type = payload && typeof payload === 'object' && payload.txn_type ? String(payload.txn_type) : null;
    if (type) {
      const cur = db.prepare('SELECT jama_txn_type AS t, supplier_id AS s FROM supplier_jama_account WHERE id = ?').get(rid);
      if (cur && (supplier_id == null || cur.s === supplier_id) && cur.t !== type) {
        return { error: 'This payment no longer matches. Refresh the page and try again.' };
      }
    }
    const res = db.prepare('DELETE FROM supplier_jama_account WHERE id = ? AND (? IS NULL OR supplier_id = ?) AND (? IS NULL OR jama_txn_type = ?)')
      .run(rid, supplier_id ?? null, supplier_id ?? null, type, type);
    return res.changes ? { success: true } : { error: 'Transaction not found' };
  }));

  ipcMain.handle('supplierTransactions:getBySupplier', wrap((supplier_id) => {
    const rows = db.prepare(`SELECT id AS transaction_id, jama_date AS date, jama_txn_type AS txn_type, jama_amount AS amount, jama_remark AS remark FROM supplier_jama_account WHERE supplier_id = ? ORDER BY jama_date DESC, id DESC`).all(supplier_id);
    return rows;
  }));


  // -----------------------
  // Notifications CRUD
  // -----------------------
  ipcMain.handle('notifications:getAll', wrap((payload = {}) => {
    const { page, limit, search } = payload;
    let query = 'SELECT * FROM notifications';
    let countQuery = 'SELECT COUNT(*) as count FROM notifications';
    const params = [];

    if (search) {
      query += ' WHERE message LIKE ? OR account_name LIKE ?';
      countQuery += ' WHERE message LIKE ? OR account_name LIKE ?';
      params.push(`%${search}%`, `%${search}%`);
    }

    query += ' ORDER BY created_at DESC';

    if (limit) {
      const offset = (page ? Math.max(page - 1, 0) : 0) * limit;
      query += ' LIMIT ? OFFSET ?';
      const rows = db.prepare(query).all(...params, limit, offset);
      const total = db.prepare(countQuery).get(...params).count;
      return { data: rows.map(r => ({ ...r })), total, page: page || 1, limit };
    }

    return db.prepare(query).all(...params);
  }));

  ipcMain.handle('notifications:getUnreadCount', wrap(() => {
    const row = db.prepare('SELECT COUNT(*) AS count FROM notifications WHERE is_read = 0').get();
    return { count: row.count };
  }));

  ipcMain.handle('notifications:markRead', wrap((id) => {
    const res = db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(id);
    if (res.changes === 0) {
      const exists = db.prepare('SELECT id FROM notifications WHERE id = ?').get(id);
      if (!exists) return { error: 'Notification not found' };
    }
    return { success: true };
  }));

  ipcMain.handle('notifications:markAllRead', wrap(() => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE is_read = 0').run();
    return { success: true };
  }));

  ipcMain.handle('notifications:delete', wrap((id) => {
    const res = db.prepare('DELETE FROM notifications WHERE id = ?').run(id);
    return res.changes ? { success: true } : { error: 'Notification not found' };
  }));

  ipcMain.handle('notifications:deleteAll', wrap(() => {
    db.prepare('DELETE FROM notifications').run();
    return { success: true };
  }));


  // -----------------------
  // Marathi Transliteration
  // -----------------------

  // Transliterate a single product by code
  ipcMain.handle('translate:toMarathi', wrap(async (code) => {
    if (!code) return { error: 'Product code required' };
    const prod = db.prepare('SELECT code, name, marathi_name FROM products WHERE code = ?').get(code);
    if (!prod) return { error: 'Product not found' };
    if (prod.marathi_name) return { success: true, marathi_name: prod.marathi_name };
    const marathiName = await transliterateToMarathi(prod.name);
    if (!marathiName) return { error: 'Transliteration failed — check internet connection' };
    db.prepare("UPDATE products SET marathi_name = ?, marathi_status = 'transliterated' WHERE code = ?").run(marathiName, code);
    return { success: true, marathi_name: marathiName };
  }));

  // Transliterate a raw product name string (no DB lookup — for ad-hoc/temporary items)
  ipcMain.handle('translate:nameToMarathi', wrap(async (name) => {
    if (!name || !name.trim()) return { error: 'Product name required' };
    const marathiName = await transliterateToMarathi(name.trim());
    if (!marathiName) return { error: 'Transliteration failed — check internet connection' };
    return { success: true, marathi_name: marathiName };
  }));


  // Check which product codes are missing Marathi names
  ipcMain.handle('translate:checkMissing', wrap((codes) => {
    if (!Array.isArray(codes) || codes.length === 0) return { missing: [] };
    const placeholders = codes.map(() => '?').join(',');
    const rows = db.prepare(
      `SELECT code FROM products WHERE code IN (${placeholders}) AND (marathi_name IS NULL OR marathi_name = '')`
    ).all(...codes);
    return { missing: rows.map(r => r.code) };
  }));

  // Get Marathi names for a list of product codes
  ipcMain.handle('translate:getMarathiNames', wrap((codes) => {
    if (!Array.isArray(codes) || codes.length === 0) return { names: {} };
    const placeholders = codes.map(() => '?').join(',');
    const rows = db.prepare(
      `SELECT code, marathi_name FROM products WHERE code IN (${placeholders}) AND marathi_name IS NOT NULL AND marathi_name != ''`
    ).all(...codes);
    const names = {};
    for (const r of rows) names[r.code] = r.marathi_name;
    return { names };
  }));
  // ── Authentication ──────────────────────────────────────

  ipcMain.handle('auth:login', wrap(({ username, password }) => {
    if (!username || typeof username !== 'string' || !password || typeof password !== 'string') {
      return { success: false, error: 'Invalid input' };
    }
    const crypto = require('crypto');
    const hash = crypto.createHash('sha256').update(password).digest('hex');
    const user = db.prepare(
      'SELECT id FROM users WHERE username = ? AND password_hash = ?'
    ).get(username, hash);
    return { success: !!user };
  }));
};
