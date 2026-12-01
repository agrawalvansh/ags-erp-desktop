// shared/ledgerGuards.js  (CHG-026)
// The ONLY place where the database triggers of the app are defined.
//
// A customer ledger row may not carry the number of an invoice that belongs to ANOTHER customer (the "E-37" pattern
// found on the real data). Existing rows are not touched; the guard fires only when a row is inserted, or when its
// number / customer actually changes — amount, date and remark edits stay possible.
//
// HOW THEY STAY UP TO DATE: installLedgerGuards() DROPs and re-CREATEs every trigger on every start of the app
// (a few microseconds). A create-only-if-missing trigger would keep an OLD definition forever in an existing database,
// so a later change to the text below would never reach it. To change a trigger: edit it here — nothing else.
// The supplier ledger has no invoice table (its numbers are free-text bill numbers), so it needs no such trigger.

const GUARD_TRIGGERS = [
  {
    name: 'trg_cust_maal_number_clash_ins',
    sql: `CREATE TRIGGER trg_cust_maal_number_clash_ins
          BEFORE INSERT ON customer_maal_account
          WHEN EXISTS (SELECT 1 FROM invoices i WHERE i.invoice_id = NEW.maal_invoice_no AND i.customer_id != NEW.customer_id)
          BEGIN
            SELECT RAISE(ABORT, 'Ledger number belongs to an invoice of another customer');
          END`,
  },
  {
    name: 'trg_cust_maal_number_clash_upd',
    sql: `CREATE TRIGGER trg_cust_maal_number_clash_upd
          BEFORE UPDATE OF maal_invoice_no, customer_id ON customer_maal_account
          WHEN (NEW.maal_invoice_no IS NOT OLD.maal_invoice_no OR NEW.customer_id IS NOT OLD.customer_id)
           AND EXISTS (SELECT 1 FROM invoices i WHERE i.invoice_id = NEW.maal_invoice_no AND i.customer_id != NEW.customer_id)
          BEGIN
            SELECT RAISE(ABORT, 'Ledger number belongs to an invoice of another customer');
          END`,
  },
];

const GUARD_TRIGGER_NAMES = GUARD_TRIGGERS.map((t) => t.name);

/** Drops and re-creates every guard trigger from the definitions above (idempotent, one transaction). */
function installLedgerGuards(db) {
  db.transaction(() => {
    for (const t of GUARD_TRIGGERS) {
      db.exec(`DROP TRIGGER IF EXISTS ${t.name}`);
      db.exec(t.sql);
    }
  })();
  return GUARD_TRIGGER_NAMES;
}

module.exports = { installLedgerGuards, GUARD_TRIGGER_NAMES };
