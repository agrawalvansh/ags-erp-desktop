// shared/settleApproved.js  (CHG-034)
// Migration v6: the owner's APPROVED accounts (decision of 2026-11-30, list of 29 Nov) whose customer balance is ₹0 or
// in credit get their still-unpaid invoices marked PAID — exactly what the one-off script (scripts/settle-invoices.cjs,
// CHG-033) does, so a production update needs no manual step. Status only: no payment, ledger amount, total or invoice
// line changes (shared/settleInvoices.js proves that and rolls back otherwise).
//
// NO CUSTOMER NAMES IN THE CODE. An approved account is stored as a one-way fingerprint of "<customer id>|<name>"
// (name trimmed, spaces collapsed, lower case). A database in which that id carries a different name — a test copy, another
// shop, a renamed customer — does not match and is left untouched. (The fingerprint hides the names from a casual reader of the
// source; it is not a security feature.) To approve more accounts later use the script, or add fingerprints with fingerprintOf().
//
// An approved account that no longer qualifies when the migration runs (it owes money again) is skipped and logged.
const crypto = require('crypto');
const { settleInvoices } = require('./settleInvoices');

const normaliseName = (name) => String(name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
/** One-way fingerprint of an account: sha256("<customer id>|<normalised name>") */
const fingerprintOf = (customerId, name) => crypto.createHash('sha256').update(`${customerId}|${normaliseName(name)}`, 'utf8').digest('hex');

// the 19 approved accounts of 2026-11-30 (sorted)
const APPROVED_FINGERPRINTS = [
  '0d07371340ecfd95603d4a4ad1861008307f1b9af171e06364a98e229450e179',
  '1fc793c38f10d101d4212920b2044880cd3e94c36b607515ca3e1568c35dac82',
  '2bfe1bbe66ee3a91ce1201da0992c7f98d5f6da05b2afcb75cb6cc6c23165ae9',
  '2effee9d68ae447c8346e79e561c83763b817a6071c3a8634adcb11bbec8d446',
  '50a18c50d54325461ebe8ec06c67a1324789ccb898f2b20b77e5c7384e134f1a',
  '6295b94c613f6d3fe5926ade6316924b2a5ef2129cecc68cb4573cda479d9b33',
  '7d89df08b336ae7f909aa45b2ed7d05d03a6aa5ee1022e738f028a24396cea01',
  '8323bffc2436ebd18fb5b2f527c654a49ba00d8a8ec2332523aacebb5d1f9bdf',
  '88dfc61547fbe04cd643fbeeb0e7e74b87db5f4c05dfd760d82e93deed4024d5',
  '89d215198a6d0eed16f274cf085196fc37a484717b1363e451650ad7791a2884',
  '9ea368a7fd2a73873d4961a96c46a9614416b0e9e3e2e664daa289ccc7d36335',
  'b581de1335475854af0f8d3b8c76cda2d1945e93e566c07cef633d5505f07d5d',
  'b86ff53d6fef1ce77e912c2c8c2669b9d573395d273c05ddf1138425da1be2d9',
  'd4bc77c15502ef9fa07ce992f9ae07a0b31c52cfc2428b74b6cff17d43bc1cb6',
  'd692ac8023326fc39b50b7d89bc09f6891aa8d655cb0d9683d3acb4eedd95b78',
  'd8e330d5e941c3bb045b86a4142f6e5aebcbb446c6e11754432f02230f67b5ac',
  'db7f8d82a6d539e5eb6a9095dd7fbd29284e6878a4189982f9cc39a3d0f44d1d',
  'e3c9fe85baeeb9801515d6daa90bc3880da5a4f0ddb0bb7dec7ff5cbf58fc87b',
  'ee2e257c4e0288c033b823a9092cf63206f5b79a31a53115fdd6bb1ac4d05efc',
];

/**
 * @param {import('better-sqlite3').Database} db
 * @param {{ fingerprints?: string[] }} [options]   (only the tests pass their own list)
 * @returns {{ approvedFound: number, skipped: Array, invoicesSet: number, notificationsCleared: number }}
 */
function settleApprovedAccounts(db, { fingerprints = APPROVED_FINGERPRINTS } = {}) {
  const wanted = new Set(fingerprints);
  const accounts = db.prepare('SELECT customer_id, name FROM customers').all()
    .filter((c) => wanted.has(fingerprintOf(c.customer_id, c.name)))
    .map((c) => c.customer_id);
  if (accounts.length === 0) return { approvedFound: 0, skipped: [], invoicesSet: 0, notificationsCleared: 0 };
  const res = settleInvoices(db, { accounts, apply: true });
  return {
    approvedFound: accounts.length,
    skipped: res.plan.filter((a) => a.outcome === 'skipped').map((a) => ({ customer_id: a.customer_id, reason: a.reason })),
    invoicesSet: res.invoicesSet,
    notificationsCleared: res.notificationsCleared,
  };
}

module.exports = { settleApprovedAccounts, fingerprintOf, normaliseName, APPROVED_FINGERPRINTS };
