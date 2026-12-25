// db.js
// Sets up the SQLite database, creates tables, and validates schema.
// Exports `db` (the database instance) and `dbError` (null if OK, string if error).
// -------------------------------------------------------------------
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const { app } = require('electron');
const { installLedgerGuards } = require('./shared/ledgerGuards');
const { rebuildInvoiceItemsForAdhoc } = require('./shared/invoiceItemsAdhoc');

const userDataPath = app.getPath('userData');
const dbPath = path.join(userDataPath, 'erp.db');
// `verbose: console.log` logs all SQL statements for debugging.
const isDev = !app.isPackaged;
const db = new Database(dbPath, isDev ? { verbose: console.log } : {});
db.pragma('foreign_keys = ON');

// ─── Safe Column Addition Helper ────────────────────────────────────────────
// Idempotent: tries SELECT first, only ALTER TABLEs if column doesn't exist.
function safeAddColumn(db, table, column, definition) {
  try {
    db.prepare(`SELECT ${column} FROM ${table} LIMIT 1`).get();
  } catch {
    db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`).run();
  }
}

// ─── Migrations ─────────────────────────────────────────────────────────────
// Each entry: { version, description, up(db) }
// Rules: sequential versions, idempotent, never edit old ones (docs/migrations.md).
//
// Migrations v1–v6 (2.6.x → 2.7.0 / 2.7.1) were REMOVED from the code in 2.8.0: every real database had already been
// upgraded to v6, and a brand-new database gets the final table layout from the CREATE TABLE statements below.
// The numbering simply goes on at v7 (every existing file already stores "version 6"). A file that is older than v6 is
// refused at start-up (see olderThanSupported) — open it once with 2.7.1 first. Old code: git history (commit 8c2ce38, the 2.7.1 release).
const FIRST_SUPPORTED_VERSION = 6;
const MIGRATIONS = [
  {
    // 2.8.0 (not released before this version, so v7 holds both parts): (a) quick sales get optional customer name / mobile / address;
    // (b) invoice lines can be AD-HOC (a hand-typed quick-sale item converted to an invoice without touching the Price List):
    // `invoice_items` gets product_name / product_size / packing_type / is_temporary and loses its foreign key to `products`
    // (a table rebuild = a data migration, see shared/invoiceItemsAdhoc.js; it skips itself when the columns already exist).
    version: 7,
    description: 'Quick sales: optional customer name / mobile / address; invoice lines may be ad-hoc (invoice_items rebuilt without the products foreign key)',
    up: (db) => {
      safeAddColumn(db, 'quick_sales', 'customer_name', "TEXT DEFAULT ''");
      safeAddColumn(db, 'quick_sales', 'customer_mobile', "TEXT DEFAULT ''");
      safeAddColumn(db, 'quick_sales', 'customer_address', "TEXT DEFAULT ''");
      const r = rebuildInvoiceItemsForAdhoc(db);
      console.log(r.skipped ? '[DB] v7: invoice_items already has the ad-hoc columns' : `[DB] v7: invoice_items rebuilt (${r.rows} row(s) verified identical)${r.backup ? `, backup ${r.backup}` : ''}`);
    }
  },
];

// A data file from before 2.7.0 (schema older than v6, or never versioned but holding data) can no longer be upgraded by
// this version. Checked BEFORE anything is created or changed, so the refused file stays exactly as it was.
function olderThanSupported(db) {
  const hasTable = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
  let version = 0;
  if (hasTable('schema_version')) {
    const row = db.prepare('SELECT version FROM schema_version WHERE id = 1').get();
    version = row ? row.version : 0;
  }
  if (version >= FIRST_SUPPORTED_VERSION) return null;
  const hasData = ['invoices', 'customers', 'suppliers', 'products', 'customer_maal_account', 'quick_sales']
    .some((t) => hasTable(t) && db.prepare(`SELECT 1 FROM ${t} LIMIT 1`).get());
  if (version === 0 && !hasData) return null;   // a brand-new, empty file
  return `This data file is from an older version of the app (database version ${version}, expected ${FIRST_SUPPORTED_VERSION} or newer).\n\n`
    + 'Open it once with version 2.7.1 first, then use this version. Nothing in the file was changed.';
}

// ─── Expected Schema ────────────────────────────────────────────────────────
// Source of truth for post-creation validation.
// Every table and column in the app must be listed here.
// validateSchema() checks the actual DB against this map on every startup.

const EXPECTED_SCHEMA = {
  products: ['code', 'name', 'size', 'cost_price', 'selling_price', 'packing_type', 'is_deleted', 'marathi_name', 'marathi_status', 'updated_at'],
  customers: ['customer_id', 'name', 'address', 'mobile', 'reminder_enabled', 'reminder_days'],
  suppliers: ['supplier_id', 'name', 'address', 'mobile', 'reminder_enabled', 'reminder_days'],
  invoices: ['invoice_id', 'customer_id', 'invoice_date', 'remark', 'packing', 'freight', 'riksha', 'grand_total', 'invoice_time', 'is_private_note', 'status', 'payment_due_days'],
  invoice_items: ['id', 'invoice_id', 'product_code', 'quantity', 'selling_price', 'product_name', 'product_size', 'packing_type', 'is_temporary'],
  customer_orders: ['order_id', 'customer_id', 'order_date', 'remark', 'status'],
  customer_order_items: ['id', 'order_id', 'product_code', 'product_name', 'product_size', 'packing_type', 'quantity', 'selling_price', 'item_remark', 'is_temporary'],
  supplier_orders: ['order_id', 'supplier_id', 'order_date', 'remark', 'status'],
  supplier_order_items: ['id', 'order_id', 'product_code', 'product_name', 'product_size', 'packing_type', 'quantity', 'cost_price', 'item_remark', 'is_temporary'],
  customer_maal_account: ['id', 'customer_id', 'maal_date', 'maal_invoice_no', 'maal_amount', 'maal_remark'],
  customer_jama_account: ['id', 'customer_id', 'jama_date', 'jama_txn_type', 'jama_amount', 'jama_remark', 'linked_invoice_id'],
  supplier_maal_account: ['id', 'supplier_id', 'maal_date', 'maal_invoice_no', 'maal_amount', 'maal_remark'],
  supplier_jama_account: ['id', 'supplier_id', 'jama_date', 'jama_txn_type', 'jama_amount', 'jama_remark'],
  quick_sales: ['qs_id', 'qs_date', 'total', 'remark', 'qs_time', 'is_private_note', 'customer_name', 'customer_mobile', 'customer_address'],
  quick_sale_items: ['id', 'qs_id', 'product_code', 'product_name', 'product_size', 'packing_type', 'quantity', 'selling_price', 'is_temporary'],
  notifications: ['id', 'type', 'account_id', 'account_name', 'invoice_no', 'invoice_date', 'pending_amount', 'message', 'is_read', 'created_at', 'reminder_key'],
  app_state: ['key', 'value'],
  document_sequences: ['doc_type', 'last_number'],
  users: ['id', 'username', 'password_hash'],
  schema_version: ['id', 'version'],
};

// ─── Schema Validator ───────────────────────────────────────────────────────
function validateSchema(db, expectedSchema) {
  const errors = [];

  for (const [table, expectedCols] of Object.entries(expectedSchema)) {
    let actualCols;
    try {
      actualCols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
    } catch {
      errors.push(`Table "${table}" does not exist`);
      continue;
    }
    if (actualCols.length === 0) {
      errors.push(`Table "${table}" does not exist`);
      continue;
    }
    for (const col of expectedCols) {
      if (!actualCols.includes(col)) {
        errors.push(`Column "${table}.${col}" is missing`);
      }
    }
  }

  return errors;
}

// ═══════════════════════════════════════════════════════════════════════════
// DATABASE INITIALIZATION
// ═══════════════════════════════════════════════════════════════════════════
let dbError = null;

try {
  const tooOld = olderThanSupported(db);
  if (tooOld) throw new Error(tooOld);

  // ─── 1. Master Data ────────────────────────────────────────

  db.prepare(`
    CREATE TABLE IF NOT EXISTS products (
      code           TEXT    PRIMARY KEY,
      name           TEXT    NOT NULL,
      size           TEXT,
      cost_price     REAL,
      selling_price  REAL,
      packing_type   TEXT,
      is_deleted     INTEGER DEFAULT 0,
      marathi_name   TEXT    DEFAULT NULL,
      marathi_status TEXT    DEFAULT 'missing',
      updated_at     TEXT    DEFAULT NULL
    )
  `).run();

  db.prepare(`
    CREATE TABLE IF NOT EXISTS customers (
      customer_id      TEXT    PRIMARY KEY,
      name             TEXT    NOT NULL,
      address          TEXT,
      mobile           TEXT,
      reminder_enabled INTEGER DEFAULT 0,
      reminder_days    INTEGER DEFAULT 0
    )
  `).run();

  db.prepare(`
    CREATE TABLE IF NOT EXISTS suppliers (
      supplier_id      TEXT    PRIMARY KEY,
      name             TEXT    NOT NULL,
      address          TEXT,
      mobile           TEXT,
      reminder_enabled INTEGER DEFAULT 0,
      reminder_days    INTEGER DEFAULT 0
    )
  `).run();

  // ─── 2. Invoices ───────────────────────────────────────────

  db.prepare(`
    CREATE TABLE IF NOT EXISTS invoices (
      invoice_id      TEXT    PRIMARY KEY,
      customer_id     TEXT    NOT NULL,
      invoice_date    TEXT    NOT NULL,
      remark          TEXT,
      packing         REAL    DEFAULT 0.0,
      freight         REAL    DEFAULT 0.0,
      riksha          REAL    DEFAULT 0.0,
      grand_total     REAL    DEFAULT 0.0,
      invoice_time    TEXT    DEFAULT NULL,
      is_private_note INTEGER DEFAULT 0,
      status          TEXT    DEFAULT 'awaiting_payment',
      payment_due_days INTEGER DEFAULT 0,
      FOREIGN KEY(customer_id) REFERENCES customers(customer_id)
    )
  `).run();

  db.prepare(`
    CREATE TABLE IF NOT EXISTS invoice_items (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id      TEXT    NOT NULL,
      product_code    TEXT    NOT NULL,
      quantity        INTEGER NOT NULL,
      selling_price   REAL    NOT NULL,
      product_name    TEXT    DEFAULT '',
      product_size    TEXT    DEFAULT '',
      packing_type    TEXT    DEFAULT '',
      is_temporary    INTEGER DEFAULT 0,
      FOREIGN KEY(invoice_id)   REFERENCES invoices(invoice_id)
    )
  `).run();

  // ─── 3. Customer Orders ───────────────────────────────────

  db.prepare(`
    CREATE TABLE IF NOT EXISTS customer_orders (
      order_id       TEXT    PRIMARY KEY,
      customer_id    TEXT    NOT NULL,
      order_date     TEXT    NOT NULL,
      remark         TEXT,
      status         TEXT,
      FOREIGN KEY(customer_id) REFERENCES customers(customer_id)
    )
  `).run();

  db.prepare(`
    CREATE TABLE IF NOT EXISTS customer_order_items (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id       TEXT    NOT NULL,
      product_code   TEXT,
      product_name   TEXT    DEFAULT '',
      product_size   TEXT    DEFAULT '',
      packing_type   TEXT    DEFAULT '',
      quantity       INTEGER NOT NULL,
      item_remark    TEXT    DEFAULT '',
      is_temporary   INTEGER DEFAULT 0,
      selling_price  REAL    DEFAULT NULL,
      FOREIGN KEY(order_id) REFERENCES customer_orders(order_id)
    )
  `).run();

  // ─── 4. Supplier Orders ──────────────────────────────────

  db.prepare(`
    CREATE TABLE IF NOT EXISTS supplier_orders (
      order_id       TEXT    PRIMARY KEY,
      supplier_id    TEXT    NOT NULL,
      order_date     TEXT    NOT NULL,
      remark         TEXT,
      status         TEXT,
      FOREIGN KEY(supplier_id) REFERENCES suppliers(supplier_id)
    )
  `).run();

  db.prepare(`
    CREATE TABLE IF NOT EXISTS supplier_order_items (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id       TEXT    NOT NULL,
      product_code   TEXT,
      product_name   TEXT    DEFAULT '',
      product_size   TEXT    DEFAULT '',
      packing_type   TEXT    DEFAULT '',
      quantity       INTEGER NOT NULL,
      item_remark    TEXT    DEFAULT '',
      is_temporary   INTEGER DEFAULT 0,
      cost_price     REAL    DEFAULT NULL,
      FOREIGN KEY(order_id) REFERENCES supplier_orders(order_id)
    )
  `).run();

  // ─── 5. Customer Accounts ────────────────────────────────

  db.prepare(`
    CREATE TABLE IF NOT EXISTS customer_maal_account (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id      TEXT    NOT NULL,
      maal_date        TEXT    NOT NULL,
      maal_invoice_no  TEXT,
      maal_amount      REAL    NOT NULL,
      maal_remark      TEXT,
      FOREIGN KEY(customer_id) REFERENCES customers(customer_id)
    )
  `).run();

  db.prepare(`
    CREATE TABLE IF NOT EXISTS customer_jama_account (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id       TEXT    NOT NULL,
      jama_date         TEXT    NOT NULL,
      jama_txn_type     TEXT    NOT NULL,
      jama_amount       REAL    NOT NULL,
      jama_remark       TEXT,
      linked_invoice_id TEXT    DEFAULT NULL,
      FOREIGN KEY(customer_id) REFERENCES customers(customer_id)
    )
  `).run();

  // ─── 6. Supplier Accounts ────────────────────────────────

  db.prepare(`
    CREATE TABLE IF NOT EXISTS supplier_maal_account (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier_id        TEXT    NOT NULL,
      maal_date          TEXT    NOT NULL,
      maal_invoice_no    TEXT,
      maal_amount        REAL    NOT NULL,
      maal_remark        TEXT,
      FOREIGN KEY(supplier_id) REFERENCES suppliers(supplier_id)
    )
  `).run();

  db.prepare(`
    CREATE TABLE IF NOT EXISTS supplier_jama_account (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier_id        TEXT    NOT NULL,
      jama_date          TEXT    NOT NULL,
      jama_txn_type      TEXT    NOT NULL,
      jama_amount        REAL    NOT NULL,
      jama_remark        TEXT,
      FOREIGN KEY(supplier_id) REFERENCES suppliers(supplier_id)
    )
  `).run();

  // ─── 7. Quick Sales ──────────────────────────────────────

  db.prepare(`
    CREATE TABLE IF NOT EXISTS quick_sales (
      qs_id           TEXT    PRIMARY KEY,
      qs_date         TEXT    NOT NULL,
      total           REAL    DEFAULT 0.0,
      remark          TEXT,
      qs_time         TEXT    DEFAULT NULL,
      is_private_note INTEGER DEFAULT 0,
      customer_name   TEXT    DEFAULT '',
      customer_mobile TEXT    DEFAULT '',
      customer_address TEXT   DEFAULT ''
    )
  `).run();

  db.prepare(`
    CREATE TABLE IF NOT EXISTS quick_sale_items (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      qs_id         TEXT    NOT NULL,
      product_code  TEXT,
      product_name  TEXT    DEFAULT '',
      product_size  TEXT    DEFAULT '',
      packing_type  TEXT    DEFAULT '',
      quantity      INTEGER NOT NULL,
      selling_price REAL    NOT NULL,
      is_temporary  INTEGER DEFAULT 0,
      FOREIGN KEY(qs_id) REFERENCES quick_sales(qs_id)
    )
  `).run();

  // ─── 8. Notifications ───────────────────────────────────

  db.prepare(`
    CREATE TABLE IF NOT EXISTS notifications (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      type            TEXT    NOT NULL,
      account_id      TEXT    NOT NULL,
      account_name    TEXT    NOT NULL,
      invoice_no      TEXT,
      invoice_date    TEXT,
      pending_amount  REAL    NOT NULL,
      message         TEXT    NOT NULL,
      is_read         INTEGER DEFAULT 0,
      created_at      TEXT    NOT NULL,
      reminder_key    TEXT    UNIQUE
    )
  `).run();

  // ─── 9. System Tables ───────────────────────────────────

  db.prepare(`
    CREATE TABLE IF NOT EXISTS app_state (
      key   TEXT PRIMARY KEY,
      value TEXT
    )
  `).run();

  db.prepare(`
    CREATE TABLE IF NOT EXISTS document_sequences (
      doc_type    TEXT    PRIMARY KEY,
      last_number INTEGER NOT NULL
    )
  `).run();

  // Initialize document sequences
  db.prepare(`INSERT OR IGNORE INTO document_sequences (doc_type, last_number) VALUES ('invoice', 0)`).run();
  db.prepare(`INSERT OR IGNORE INTO document_sequences (doc_type, last_number) VALUES ('customer_order', 0)`).run();
  db.prepare(`INSERT OR IGNORE INTO document_sequences (doc_type, last_number) VALUES ('supplier_order', 0)`).run();
  db.prepare(`INSERT OR IGNORE INTO document_sequences (doc_type, last_number) VALUES ('quick_sale', 0)`).run();

  // ─── 10. Users (Authentication) ──────────────────────────

  db.prepare(`
    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      username      TEXT    UNIQUE NOT NULL,
      password_hash TEXT    NOT NULL
    )
  `).run();

  // ═════════════════════════════════════════════════════════════════════════
  // PERFORMANCE INDEXES (idempotent — safe to run every startup)
  // ═════════════════════════════════════════════════════════════════════════

  db.prepare('CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices(customer_id)').run();
  db.prepare('CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices(invoice_date)').run();
  db.prepare('CREATE INDEX IF NOT EXISTS idx_invoice_items ON invoice_items(invoice_id)').run();
  db.prepare('CREATE INDEX IF NOT EXISTS idx_cust_maal_customer ON customer_maal_account(customer_id)').run();
  db.prepare('CREATE INDEX IF NOT EXISTS idx_cust_maal_invoice ON customer_maal_account(maal_invoice_no)').run();
  db.prepare('CREATE INDEX IF NOT EXISTS idx_cust_jama_customer ON customer_jama_account(customer_id)').run();
  db.prepare('CREATE INDEX IF NOT EXISTS idx_jama_linked_invoice ON customer_jama_account(linked_invoice_id)').run();
  db.prepare('CREATE INDEX IF NOT EXISTS idx_sup_maal_supplier ON supplier_maal_account(supplier_id)').run();
  db.prepare('CREATE INDEX IF NOT EXISTS idx_sup_jama_supplier ON supplier_jama_account(supplier_id)').run();
  db.prepare('CREATE INDEX IF NOT EXISTS idx_cust_order_customer ON customer_orders(customer_id)').run();
  db.prepare('CREATE INDEX IF NOT EXISTS idx_sup_order_supplier ON supplier_orders(supplier_id)').run();
  db.prepare('CREATE INDEX IF NOT EXISTS idx_qs_items ON quick_sale_items(qs_id)').run();
  db.prepare('CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(is_read)').run();

  // ═════════════════════════════════════════════════════════════════════════
  // DATABASE GUARDS (CHG-026) — definitions live in shared/ledgerGuards.js; they are DROPped and
  // re-CREATEd on every start, so an edited definition always reaches an existing database.
  // ═════════════════════════════════════════════════════════════════════════
  installLedgerGuards(db);

  // ═════════════════════════════════════════════════════════════════════════
  // SCHEMA VERSION + MIGRATION RUNNER
  // ═════════════════════════════════════════════════════════════════════════

  db.prepare(`
    CREATE TABLE IF NOT EXISTS schema_version (
      id      INTEGER PRIMARY KEY CHECK (id = 1),
      version INTEGER NOT NULL DEFAULT 0
    )
  `).run();
  db.prepare('INSERT OR IGNORE INTO schema_version (id, version) VALUES (1, 0)').run();

  let currentDbVersion = db.prepare('SELECT version FROM schema_version WHERE id = 1').get().version;

  // Safety: if the file CLAIMS to be up to date (stored version = the newest migration) but columns are actually missing,
  // reset the version so the migrations run again. Handles edge cases like a DB copy/sync with a stale schema_version.
  // A file that is merely BEHIND (e.g. version 6 while v7 is new) is not reset: it just runs its pending migrations, so an
  // older migration — in future perhaps a data migration — is never replayed only because a new column does not exist yet.
  const latestVersion = MIGRATIONS[MIGRATIONS.length - 1].version;
  if (currentDbVersion >= latestVersion) {
    const preErrors = validateSchema(db, EXPECTED_SCHEMA);
    if (preErrors.length > 0) {
      console.log(`[DB] Schema version is ${currentDbVersion} but ${preErrors.length} column(s) missing — resetting to 0`);
      db.prepare('UPDATE schema_version SET version = 0 WHERE id = 1').run();
      currentDbVersion = 0;
    }
  }

  const pendingMigrations = MIGRATIONS.filter(m => m.version > currentDbVersion);

  if (pendingMigrations.length > 0) {
    // Create backup before running migrations
    const backupPath = dbPath + '.pre-migration';
    try {
      fs.copyFileSync(dbPath, backupPath);
      console.log(`[DB] Backup created at ${backupPath}`);
    } catch (backupErr) {
      console.warn('[DB] Could not create backup:', backupErr.message);
    }

    console.log(`[DB] Running ${pendingMigrations.length} pending migration(s) from v${currentDbVersion}...`);
    let migrationFailed = false;
    for (const migration of pendingMigrations) {
      try {
        const runMigration = db.transaction(() => {
          migration.up(db);
          db.prepare('UPDATE schema_version SET version = ? WHERE id = 1').run(migration.version);
        });
        runMigration();
        console.log(`[DB] ✓ Migration v${migration.version}: ${migration.description}`);
      } catch (err) {
        dbError = `Migration v${migration.version} failed: ${err.message}\n\nDescription: ${migration.description}\n\nA backup of your database was saved at:\n${backupPath}`;
        migrationFailed = true;
        break;
      }
    }

    // Delete backup after successful migration
    if (!migrationFailed) {
      try {
        fs.unlinkSync(backupPath);
        console.log('[DB] Migration successful — backup removed');
      } catch { /* backup may not exist if copyFileSync failed */ }
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // SCHEMA VALIDATION (runs every startup, after migrations)
  // ═════════════════════════════════════════════════════════════════════════

  if (!dbError) {
    const schemaErrors = validateSchema(db, EXPECTED_SCHEMA);
    if (schemaErrors.length > 0) {
      const finalVersion = db.prepare('SELECT version FROM schema_version WHERE id = 1').get().version;
      const expectedVersion = MIGRATIONS.length > 0 ? MIGRATIONS[MIGRATIONS.length - 1].version : 0;
      dbError = `Database schema validation failed:\n\n`
        + schemaErrors.join('\n')
        + `\n\nCurrent DB version: ${finalVersion}`
        + `\nExpected DB version: ${expectedVersion}`;
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // DATA SEEDING (runs every startup, idempotent)
  // ═════════════════════════════════════════════════════════════════════════

  // Seed default user on first run only
  const crypto = require('crypto');
  const existingUser = db.prepare('SELECT id FROM users WHERE username = ?').get('amit_agrawal');
  if (!existingUser) {
    const hash = crypto.createHash('sha256').update('Amit@1234').digest('hex');
    db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run('amit_agrawal', hash);
  }

} catch (err) {
  console.error('[DB Init] Fatal error:', err.message);
  dbError = `Database initialization failed:\n\n${err.message}`;
}

// ─── Export ──────────────────────────────────────────────
module.exports = db;
module.exports.dbError = dbError;