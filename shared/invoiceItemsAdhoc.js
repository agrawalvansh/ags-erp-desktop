// shared/invoiceItemsAdhoc.js
// Part of migration v7 (2.8.0): `invoice_items` gets the columns of an AD-HOC line (product_name, product_size, packing_type,
// is_temporary) and loses its foreign key to `products` (an ad-hoc line is not in the Price List). SQLite cannot drop a foreign key
// in place, so the table is rebuilt: new table -> copy every row with its id -> drop -> rename -> index.
//
// This is a DATA migration (docs/migrations.md, rule 7): permanent backup copy first, one transaction (the caller's), and a
// post-check that THROWS (the transaction then rolls back and the file stays as it was). Idempotent: a table that already has
// `is_temporary` is left alone. The rebuilt table keeps the exact column types of the old one — `quantity INTEGER` included:
// a fractional quantity (3 decimals are allowed) stays a REAL in an INTEGER column, so it is never rounded by the copy.
const fs = require('fs');
const crypto = require('crypto');

const OLD_COLUMNS = 'id, invoice_id, product_code, quantity, selling_price';

const CREATE_SQL = `
  CREATE TABLE invoice_items_rebuild (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_id      TEXT    NOT NULL,
    product_code    TEXT    NOT NULL,
    quantity        INTEGER NOT NULL,
    selling_price   REAL    NOT NULL,
    product_name    TEXT    DEFAULT '',
    product_size    TEXT    DEFAULT '',
    packing_type    TEXT    DEFAULT '',
    is_temporary    INTEGER DEFAULT 0,
    FOREIGN KEY(invoice_id) REFERENCES invoices(invoice_id)
  )`;

/** Fingerprint of the old columns, values AND storage types (so an INTEGER that became a REAL, or the reverse, is caught). */
function fingerprint(db) {
  const h = crypto.createHash('sha256');
  let rows = 0;
  for (const r of db.prepare(`SELECT ${OLD_COLUMNS}, typeof(quantity) AS tq, typeof(selling_price) AS tp FROM invoice_items ORDER BY id`).iterate()) {
    h.update(`${r.id}|${r.invoice_id}|${r.product_code}|${r.quantity}|${r.tq}|${r.selling_price}|${r.tp}\n`);
    rows++;
  }
  return { rows, hash: h.digest('hex') };
}

/**
 * @returns {{ skipped: boolean, rows?: number, backup?: string|null }}
 */
function rebuildInvoiceItemsForAdhoc(db) {
  const cols = db.prepare('PRAGMA table_info(invoice_items)').all().map((c) => c.name);
  if (cols.includes('is_temporary')) return { skipped: true };

  const before = fingerprint(db);
  const fkBefore = db.prepare('PRAGMA foreign_key_check(invoice_items)').all().length;   // a problem that was already there is not this migration's

  // permanent safety copy next to erp.db (the .pre-migration copy is deleted after a successful start); nothing to protect in an empty table
  let backup = null;
  if (before.rows > 0) {
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    backup = `${db.name}.backup-v7-${stamp}`;
    // db.js copied the file to `.pre-migration` BEFORE running any migration, so that copy is a guaranteed pre-upgrade image; this runs inside
    // the migration transaction, where the live file could already hold part of the change. Without that copy (it could not be made) use the file.
    const preMigration = `${db.name}.pre-migration`;
    fs.copyFileSync(fs.existsSync(preMigration) ? preMigration : db.name, backup);
  }

  db.exec('DROP TABLE IF EXISTS invoice_items_rebuild');
  db.exec(CREATE_SQL);
  db.exec(`INSERT INTO invoice_items_rebuild (${OLD_COLUMNS}) SELECT ${OLD_COLUMNS} FROM invoice_items`);
  db.exec('DROP TABLE invoice_items');
  db.exec('ALTER TABLE invoice_items_rebuild RENAME TO invoice_items');
  db.exec('CREATE INDEX IF NOT EXISTS idx_invoice_items ON invoice_items(invoice_id)');

  const after = fingerprint(db);
  if (after.rows !== before.rows || after.hash !== before.hash) {
    throw new Error(`invoice_items rebuild check failed: ${before.rows} row(s) before, ${after.rows} after (values or types changed)`);
  }
  const fkAfter = db.prepare('PRAGMA foreign_key_check(invoice_items)').all().length;
  if (fkAfter > fkBefore) throw new Error(`invoice_items rebuild check failed: ${fkAfter - fkBefore} new row(s) point at a missing invoice`);
  const flagged = db.prepare("SELECT COUNT(*) AS n FROM invoice_items WHERE is_temporary != 0 OR product_name != '' OR product_size != '' OR packing_type != ''").get().n;
  if (flagged) throw new Error('invoice_items rebuild check failed: existing lines must all be normal lines');
  return { skipped: false, rows: after.rows, backup };
}

module.exports = { rebuildInvoiceItemsForAdhoc, fingerprint };
