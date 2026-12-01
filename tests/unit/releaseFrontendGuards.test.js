// Source guards for the screen-level fixes of the 2.7.0 release review. Each of these was a real defect found in the full-diff
// review; the screens cannot be driven from plain Node, so the guard checks that the fixing code is still there.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = (rel) => fs.readFileSync(path.join(__dirname, '..', '..', 'src', rel), 'utf8');

test('customer and supplier lists fetch the whole list (the screen pages it) — not one server page of 25 that is paged again', () => {
  for (const f of ['modules/accounts/BuyerAccount.jsx', 'modules/accounts/SupplierAccount.jsx']) {
    const s = src(f);
    assert.match(s, /limit:\s*null/, `${f}: must ask for the whole list`);
    assert.doesNotMatch(s, /page:\s*currentPage/, `${f}: must not send a server page`);
  }
});

test('Ctrl+N on the customer list opens the add-customer route that exists', () => {
  assert.match(src('modules/accounts/BuyerAccount.jsx'), /navigate\('\/accounts\/customers\/add'\)/);
  assert.doesNotMatch(src('modules/accounts/BuyerAccount.jsx'), /\/accounts\/buyers\/add/);
});

test('deleting a customer / supplier checks the result, and every confirmed delete sets savedRef before navigate()', () => {
  for (const [f, ch] of [['modules/accounts/AddBuyerAccount.jsx', 'customers:delete'], ['modules/accounts/AddSupplierAccount.jsx', 'suppliers:delete']]) {
    const s = src(f);
    assert.ok(s.includes(`const res = await window.api.invoke('${ch}'`), `${f}: result must be read`);
    assert.match(s, /res\.error/, `${f}: result must be checked for an error`);
  }
  for (const f of ['modules/accounts/AddBuyerAccount.jsx', 'modules/accounts/AddSupplierAccount.jsx', 'modules/accounts/AddAccountEntry.jsx', 'modules/accounts/AddSupplierAccountEntry.jsx']) {
    assert.match(src(f), /savedRef\.current = true;[^\n]*\n\s*navigate\(/, `${f}: savedRef must be set immediately before navigate() after a delete`);
  }
});

test('create-mode forms are dirty as soon as name, address OR mobile is filled in', () => {
  for (const f of ['modules/accounts/AddBuyerAccount.jsx', 'modules/accounts/AddSupplierAccount.jsx']) {
    assert.match(src(f), /if \(!isEdit\) return name\.trim\(\) !== '' \|\| address\.trim\(\) !== '' \|\| mobile\.trim\(\) !== ''/, f);
  }
});

test('ledger date filters use local dates (parseDate) so the From day is not dropped, and a switched-on reminder has at least 1 day', () => {
  for (const f of ['modules/accounts/BuyerAccountDetail.jsx', 'modules/accounts/SupplierAccountDetail.jsx']) {
    const s = src(f);
    assert.match(s, /const fromDateObj = parseDate\(fromDate\)/, f);
    assert.match(s, /const toDateObj = parseDate\(toDate\)/, f);
    assert.doesNotMatch(s, /new Date\(fromDate\)|new Date\(toDate\)/, `${f}: UTC date parsing must not come back`);
  }
  assert.match(src('modules/accounts/BuyerAccountDetail.jsx'), /Math\.max\(1, found\.reminder_days \|\| 0\)/);
});

test('every save screen ignores a second save while the first is running, and holding Ctrl+S does not repeat it', () => {
  for (const f of ['modules/invoice/Invoice.jsx', 'modules/quick-sales/CreateQuickSales.jsx', 'modules/orders/AddCustomerOrder.jsx', 'modules/orders/AddSupplierOrder.jsx']) {
    const s = src(f);
    assert.match(s, /const savingRef = useRef\(false\)/, `${f}: saving guard`);
    assert.match(s, /if \(savingRef\.current\) return;\s*\n\s*savingRef\.current = true;\s*\n\s*try \{ await \w+\(\); \} finally \{ savingRef\.current = false; \}/, `${f}: guard must be released in finally`);
    assert.match(s, /if \(e\.repeat\) return;/, `${f}: key repeat must be ignored`);
  }
});

test('invoice and quick-sale PDFs start a new page instead of drawing the note / totals below the page', () => {
  for (const f of ['modules/invoice/generateInvoicePDF.js', 'modules/quick-sales/generateQuickSalePDF.js']) {
    const s = src(f);
    assert.match(s, /const ensureRoom = /, f);
    assert.match(s, /totalsY = ensureRoom\(totalsY,/, f);
    assert.match(s, /remarkY = ensureRoom\(remarkY,/, f);
  }
});

test('"Delete Filtered" on the ledger pages only appears while a filter (From, To or search) is set', () => {
  for (const f of ['modules/accounts/BuyerAccountDetail.jsx', 'modules/accounts/SupplierAccountDetail.jsx']) {
    assert.match(src(f), /\(fromDate \|\| toDate \|\| searchQuery\.trim\(\)\) && \(maalData\.length > 0 \|\| jamaData\.length > 0\)/, f);
  }
});

test('the product form checks the api answer: a refused create must not archive the old product', () => {
  const s = src('modules/priceList/AddPriceListProduct.jsx');
  assert.match(s, /must\(await window\.api\.createProduct\(newProductBody\)\);\s*\n\s*must\(await window\.api\.deleteProduct\(originalCode\)\)/);
  assert.doesNotMatch(s, /^\s*await window\.api\.(createProduct|deleteProduct|updateProduct)/m, 'a bare await would ignore { error }');
});

test('supplier ledger delete sends the entry number / type with the row id (guard rail: id AND number must match)', () => {
  const s = src('modules/accounts/SupplierAccountDetail.jsx');
  assert.match(s, /'suppliersMaal:delete', \{ id: row\.maalDbId, supplier_id: slug, invoice_number: row\.maalInvoiceNumber \}/);
  assert.match(s, /'supplierTransactions:delete', \{ id: row\.transactionId, supplier_id: slug, txn_type: row\.jamaTxnType \}/);
});

test('E-02: the saved invoice is loaded once per invoice number, not again on every change of the product list', () => {
  const s = src('modules/invoice/Invoice.jsx');
  assert.match(s, /const loadKey = `\$\{invoiceNo\}\|\$\{products\.length > 0 \? 'catalog' : 'no-catalog'\}`;\s*\n\s*if \(loadedKeyRef\.current === loadKey\) return;/);
  assert.match(s, /loadedKeyRef\.current = '';/, 'the guard resets when there is no invoice number');
});
