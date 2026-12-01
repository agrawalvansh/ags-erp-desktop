// Paper size of every printed document. The shop prints on A5 most of the time and on A4 now and then (one tray, one
// size at a time), so each PDF must come out at exactly the chosen size, A5 must be the default, and nothing may start
// outside the page (the original problem: an A4-sized page printed on A5 paper lost the left and right edges).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const esbuild = require('esbuild');
const { pathToFileURL } = require('node:url');

const root = path.join(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ags-paper-'));
const entry = path.join(tmp, 'entry.js');
const files = {
  invoice: 'src/modules/invoice/generateInvoicePDF.js',
  quick: 'src/modules/quick-sales/generateQuickSalePDF.js',
  order: 'src/modules/orders/generateOrderPDF.js',
  price: 'src/modules/priceList/generatePriceListPDF.js',
  ledger: 'src/modules/accounts/generateLedgerPDF.js',
};
fs.writeFileSync(entry, Object.entries(files).map(([k, f]) => `export * as ${k} from ${JSON.stringify(path.join(root, f).replace(/\\/g, '/'))};`).join('\n'));
esbuild.buildSync({ entryPoints: [entry], outfile: path.join(tmp, 'bundle.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'error', loader: { '.js': 'jsx' } });
const M = require(path.join(tmp, 'bundle.cjs'));

const MM = 72 / 25.4;
const items = Array.from({ length: 14 }, (_, i) => ({
  productName: i % 3 ? 'Fortune Soyabean Oil Refined' : 'Basmati Rice Premium Aged Long Grain', size: '1 Kg', quantity: 2.5, packingType: 'Pc',
  sellingPrice: 165, costPrice: 150, amount: 412.5, code: 'p' + i, itemRemark: 'Deliver by evening',
}));
const ledgerRows = (n, f) => Array.from({ length: n }, (_, i) => f(i));

const make = {
  invoice: (paper) => M.invoice.generateInvoicePDF({ invoiceNo: 'E-1', invoiceDate: '2026-11-22', buyer: 'Vansh Agrawal', customerId: 'AGS-C-2', address: 'Flat 4, Shree Apartments, Near Market Road, Pune 411001', mobileNo: '9999999999',
    invoiceItems: items, total: 5775, packing: 50, freight: 0, riksha: 0, roundOff: 0, grandTotal: 5825, remark: 'Handle with care', payments: [], paper }),
  quick: (paper) => M.quick.generateQuickSalePDF({ qsId: 'QS-1', saleDate: '2026-11-22', invoiceItems: items, total: 5775, roundOff: 0, grandTotal: 5775, remark: 'x', paper }),
  order: (paper) => M.order.generateOrderPDF({ orderType: 'Customer Order', orderId: 'O-C-1', orderDate: '2026-11-22', partyName: 'Vansh Agrawal', mobileNo: '9999999999', address: 'Pune', status: 'Received', remark: 'x', orderItems: items, paper }),
  price: (paper) => M.price.generatePriceListPDF({ products: items.map((i) => ({ ...i, updatedAt: '2026-11-20' })), includeCostPrice: true, paper }),
  ledger: (paper) => M.ledger.generateLedgerPDF({ buyer: { name: 'Vansh Agrawal', mobile: '9999999999', address: 'Flat 4, Shree Apartments, Near Market Road, Pune 411001' }, slug: 'AGS-C-2', fromDate: '', toDate: '', fileDate: '2026-11-22', formatDate: (d) => d, grandTotal: 1234,
    maalTotal: 3000, jamaTotal: 1766, maalData: ledgerRows(30, (i) => ({ maalDate: '2026-01-01', maalInvoiceNumber: `E-${1000 + i}`, maalAmount: 100 })), jamaData: ledgerRows(12, () => ({ jamaDate: '2026-01-01', jamaTxnType: 'Cash', jamaAmount: 100 })), paper }),
};

const raw = (res) => Buffer.from(res.pdfBase64, 'base64').toString('latin1');
const boxes = (res) => [...raw(res).matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [+m[1], +m[2]]);
const textRuns = (res) => [...raw(res).matchAll(/stream\n([\s\S]*?)\nendstream/g)].flatMap((m) =>
  [...m[1].matchAll(/([\d.]+) ([\d.]+) Td\s*\n?\((.*?)\) Tj/g)].map((r) => ({ xmm: +r[1] / MM, t: r[3] })));
const near = (a, b) => Math.abs(a - b) < 0.6;

const SIZES = { A5: [148, 210], A4: [210, 297] };

for (const doc of Object.keys(make)) {
  test(`${doc}: A5 is the default and A4 is only used when asked for`, () => {
    for (const choice of [undefined, 'A5', 'a4', 'junk', null]) {
      const res = make[doc](choice);
      assert.equal(res.paper, 'A5', `${doc} with paper=${String(choice)} should be A5`);
      boxes(res).forEach(([w, h]) => assert.ok(near(w / MM, 148) && near(h / MM, 210), `${doc} page is ${(w / MM).toFixed(1)}x${(h / MM).toFixed(1)}mm`));
    }
    const a4 = make[doc]('A4');
    assert.equal(a4.paper, 'A4');
    const [w, h] = SIZES.A4;
    boxes(a4).forEach(([bw, bh]) => {
      const bwMM = bw / MM, bhMM = bh / MM;
      const ok = (near(bwMM, w) && near(bhMM, h)) || (doc === 'ledger' && near(bwMM, h) && near(bhMM, w)); // the A4 ledger stays landscape
      assert.ok(ok, `${doc} A4 page is ${bwMM.toFixed(1)}x${bhMM.toFixed(1)}mm`);
    });
  });

  test(`${doc}: on A5 nothing starts outside the 148 mm page (no cropping at the left or right edge)`, () => {
    const res = make[doc]('A5');
    const runs = textRuns(res);
    assert.ok(runs.length > 20, 'the PDF has text');
    const minX = Math.min(...runs.map((r) => r.xmm)), maxX = Math.max(...runs.map((r) => r.xmm));
    assert.ok(minX >= 7.5, `${doc}: leftmost text starts at ${minX.toFixed(1)} mm (must keep the 8 mm margin)`);
    assert.ok(maxX < 148 - 8, `${doc}: a text starts at ${maxX.toFixed(1)} mm — too far right for a 148 mm page`);
  });
}

test('A5 page count: documents grow to more pages instead of shrinking or overflowing', () => {
  assert.ok(boxes(make.invoice('A5')).length >= 1);
  assert.ok(boxes(make.invoice('A5')).length >= boxes(make.invoice('A4')).length, 'A5 never has fewer pages than A4 for the same content');
});

test('A5 ledger is PORTRAIT (A5 paper is loaded upright) and keeps both tables side by side, aligned', () => {
  const res = make.ledger('A5');
  boxes(res).forEach(([w, h]) => assert.ok(h > w, 'portrait'));
  const pages = [...raw(res).matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => [...m[1].matchAll(/([\d.]+) ([\d.]+) Td\s*\n?\((.*?)\) Tj/g)].map((r) => ({ y: +(210 - (+r[2]) / MM).toFixed(1), t: r[3] })));
  const ys = (runs, text) => runs.filter((r) => r.t === text).map((r) => r.y);
  assert.deepEqual(ys(pages[0], 'Sales'), ys(pages[0], 'Payments'), 'headings on one line');
  assert.deepEqual(ys(pages[0], 'Invoice'), ys(pages[0], 'Type'), 'header rows on one line');
  assert.equal(pages.flat().filter((r) => /^Balance /.test(r.t)).length, 1, 'balance printed once');
  assert.ok(pages[pages.length - 1].some((r) => /^Balance Receivable: 1,234$/.test(r.t)), 'balance on the last page');
});

test('paper helper: A5 is the default; anything that is not exactly A4 is A5', async () => {
  const { DEFAULT_PAPER, normalizePaper } = await import(pathToFileURL(path.join(root, 'src', 'utils', 'paper.js')).href);
  assert.equal(DEFAULT_PAPER, 'A5');
  assert.equal(normalizePaper('A4'), 'A4');
  for (const v of [undefined, null, '', 'A5', 'a4', 'Letter']) assert.equal(normalizePaper(v), 'A5');
});

test('every printable page hands the print dialog a "build the PDF for this paper" function (paper is chosen in the dialog)', () => {
  const pages = ['modules/invoice/Invoice.jsx', 'modules/quick-sales/CreateQuickSales.jsx', 'modules/orders/AddCustomerOrder.jsx', 'modules/orders/AddSupplierOrder.jsx',
    'modules/accounts/BuyerAccountDetail.jsx', 'modules/accounts/SupplierAccountDetail.jsx', 'modules/priceList/PriceList.jsx'];
  for (const page of pages) {
    const src = fs.readFileSync(path.join(root, 'src', page), 'utf8');
    assert.doesNotMatch(src, /useA4|PaperSizeToggle|paperFor/, `${page}: no paper tick on the page any more`);
    assert.match(src, /\(paper\) => (generate\w+PDF|buildLedgerPDF)\(|pdf\.openPdf\(generateLedgerPDF\)|showPrinterSelection\(\(paper\)/, `${page}: must pass a function that takes the paper`);
  }
  const modal = fs.readFileSync(path.join(root, 'src', 'components', 'PrinterSelectionModal.jsx'), 'utf8');
  assert.match(modal, /Paper size/); assert.match(modal, /type="radio"/);
  const hook = fs.readFileSync(path.join(root, 'src', 'hooks', 'usePdfActions.jsx'), 'utf8');
  assert.match(hook, /generate\(DEFAULT_PAPER\)/, 'the dialog always opens on A5');
});

test('order PDF prints the advance payment (customer: received, supplier: paid) on A5 and A4, and nothing when there is none', () => {
  const texts = (res) => [...raw(res).matchAll(/stream\n([\s\S]*?)\nendstream/g)].flatMap((m) => [...m[1].matchAll(/\((.*?)\) Tj/g)].map((r) => r[1]));
  for (const paper of ['A5', 'A4']) {
    const cust = M.order.generateOrderPDF({ orderType: 'Customer Order', orderId: 'O-C-1', orderDate: '2026-11-23', partyName: 'Vansh', orderItems: items, paymentAmount: 100, paymentType: 'Cash', paymentDate: '2026-11-23', paper });
    const t = texts(cust);
    assert.ok(t.includes('Advance Received'), `${paper}: label`);
    assert.ok(t.includes('Rs. 100'), `${paper}: amount`);
    assert.ok(t.some((x) => /Cash/.test(x) && /23\/11\/2026/.test(x)), `${paper}: type and date`);
    const sup = M.order.generateOrderPDF({ orderType: 'Supplier Order', orderId: 'O-S-1', orderDate: '2026-11-23', partyName: 'Ramesh', orderItems: items, paymentAmount: '2500', paymentType: 'UPI', paymentDate: '2026-11-22', paper });
    assert.ok(texts(sup).includes('Advance Paid') && texts(sup).includes('Rs. 2,500'), `${paper}: supplier order`);
    const none = texts(M.order.generateOrderPDF({ orderType: 'Customer Order', orderId: 'O-C-2', orderDate: '2026-11-23', partyName: 'Vansh', orderItems: items, paymentAmount: 0, paper }));
    assert.ok(!none.some((x) => /Advance/.test(x)), `${paper}: no advance, no line`);
  }
});

test('invoice and quick-sale totals never run off the bottom of the page, never orphan NOTE:, and never split note/totals onto a blank extra page', () => {
  const longNote = 'Deliver after 5 pm, call before coming. '.repeat(12);
  const shortNote = 'cash paid.';
  const payments = Array.from({ length: 6 }, (_, i) => ({ payment_amount: 100, payment_type: 'Cash', payment_date: '2026-11-2' + i, remark: '' }));
  const perPage = (res) => [...raw(res).matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) =>
    [...m[1].matchAll(/([\d.]+) ([\d.]+) Td\s*\n?\((.*?)\) Tj/g)].map((r) => ({ fromBottom: +r[2] / MM, t: r[3] }))
  );
  for (const paper of ['A5', 'A4']) {
    const heightMM = paper === 'A5' ? 210 : 297;
    for (let n = 1; n <= 40; n++) {
      const its = items.slice(0, 1).flatMap(() => Array.from({ length: n }, (_, i) => ({ ...items[i % items.length], code: 'p' + i })));
      const checks = {
        invoiceShort: M.invoice.generateInvoicePDF({ invoiceNo: 'E-1', invoiceDate: '2026-11-22', buyer: 'Vansh', customerId: 'AGS-C-2', invoiceItems: its, total: 5775, packing: 50, freight: 20, riksha: 10, roundOff: 0.3, grandTotal: 5855, remark: shortNote, payments: [], paper }),
        quickShort: M.quick.generateQuickSalePDF({ qsId: 'QS-295', saleDate: '2026-11-24', invoiceItems: its, total: 80477, roundOff: 0, grandTotal: 80477, remark: shortNote, paper }),
        invoice: M.invoice.generateInvoicePDF({ invoiceNo: 'E-1', invoiceDate: '2026-11-22', buyer: 'Vansh', customerId: 'AGS-C-2', invoiceItems: its, total: 5775, packing: 50, freight: 20, riksha: 10, roundOff: 0.3, grandTotal: 5855, remark: longNote, payments, paymentsList: payments, paper }),
        quick: M.quick.generateQuickSalePDF({ qsId: 'QS-1', saleDate: '2026-11-22', invoiceItems: its, total: 5775, roundOff: 0.3, grandTotal: 5775, remark: longNote, paper }),
      };
      for (const [name, res] of Object.entries(checks)) {
        const pgs = perPage(res);
        assert.ok(pgs.every((p) => p.length > 0), `${name} ${paper} ${n} items: a blank page (note/totals skipped a whole page)`);
        const runs = pgs.flat();
        const lowest = Math.min(...runs.map((r) => r.fromBottom));
        assert.ok(lowest >= 6, `${name} ${paper} with ${n} items: a line sits ${lowest.toFixed(1)} mm from the bottom edge (off the page or in the margin)`);
        assert.ok(lowest <= heightMM, 'sanity');
        assert.ok(runs.some((r) => r.t === 'Grand Total'), `${name} ${paper} ${n} items: the Grand Total line must be printed`);
        const notePage = pgs.findIndex((p) => p.some((r) => r.t === 'NOTE:'));
        const textPage = pgs.findIndex((p) => p.some((r) => r.t.includes('cash paid.') || r.t.includes('Deliver after')));
        const subtotalPage = pgs.findIndex((p) => p.some((r) => r.t === 'Subtotal'));
        const grandPage = pgs.findIndex((p) => p.some((r) => r.t === 'Grand Total'));
        assert.equal(notePage, textPage, `${name} ${paper} ${n} items: NOTE: and its first line must stay on the same page`);
        if (name.endsWith('Short')) {
          assert.equal(notePage, subtotalPage, `${name} ${paper} ${n} items: short note and Subtotal must sit together on the same page`);
          assert.equal(subtotalPage, grandPage, `${name} ${paper} ${n} items: Subtotal and Grand Total must stay on the same page`);
        }
      }
    }
  }
});

test('order and price-list PDFs never clip footers off the bottom and wrap long A5 party info cleanly', () => {
  const perPage = (res) => [...raw(res).matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) =>
    [...m[1].matchAll(/([\d.]+) ([\d.]+) Td\s*\n?\((.*?)\) Tj/g)].map((r) => ({ xmm: +r[1] / MM, fromBottom: +r[2] / MM, t: r[3] }))
  );
  for (const paper of ['A5', 'A4']) {
    for (let n = 1; n <= 40; n++) {
      const its = Array.from({ length: n }, (_, i) => ({ ...items[i % items.length], code: 'p' + i }));
      for (const remark of ['', 'Urgent dispatch before evening.', 'Deliver after 5 pm, call before coming. '.repeat(10)]) {
        const ord = M.order.generateOrderPDF({
          orderType: 'Customer Order', orderId: 'O-C-1', orderDate: '2026-11-23',
          partyName: 'Shree Mahalaxmi Stainless Steel & Pooja Bhandar', mobileNo: '9876543210',
          address: 'Shop 12, Ground Floor, Sarafa Bazaar Road, Near Clock Tower, Nashik 422001',
          status: 'Received', remark, orderItems: its,
          paymentAmount: 500, paymentType: 'Cash', paymentDate: '2026-11-23', paper,
        });
        const ordPages = perPage(ord);
        const ordRuns = ordPages.flat();
        assert.ok(ordPages.every((p) => p.length > 0), `order ${paper} ${n} items: a blank page`);
        assert.ok(Math.min(...ordRuns.map((r) => r.fromBottom)) >= 6, `order ${paper} ${n} items clipped bottom`);
        assert.ok(ordRuns.some((r) => /Total Items:/.test(r.t)), `order ${paper} ${n} items missing Total Items`);
        assert.ok(ordRuns.some((r) => r.t === 'Advance Received'), `order ${paper} ${n} items missing Advance`);
        // the Total Items line and the Advance row are one block: never one on a page and the other on the next
        const totalPage = ordPages.findIndex((p) => p.some((r) => /Total Items:/.test(r.t)));
        const advPage = ordPages.findIndex((p) => p.some((r) => r.t === 'Advance Received'));
        assert.equal(totalPage, advPage, `order ${paper} ${n} items (remark ${remark.length} chars): Total Items on page ${totalPage + 1}, Advance on page ${advPage + 1}`);
      }

      const price = M.price.generatePriceListPDF({ products: its.map((it) => ({ ...it, updatedAt: '2026-11-20' })), includeCostPrice: true, paper });
      const priceRuns = perPage(price).flat();
      assert.ok(Math.min(...priceRuns.map((r) => r.fromBottom)) >= 6, `price ${paper} ${n} items clipped bottom`);
      assert.ok(priceRuns.some((r) => r.t === `Total Products: ${n}`), `price ${paper} ${n} items missing footer`);
    }
  }
});
