import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatWhole } from '../../utils/formatMoney';
import { normalizePaper } from '../../utils/paper';
import { formatDMY, getLocalDateString } from '../../utils/dateUtils';
import { clipToWidth } from '../../utils/pdfLayout';

// Paper layouts of the two side-by-side tables (millimetres; font sizes in points). A4 = the original values: landscape.
// A5 (the default) is PORTRAIT: A5 paper is loaded upright in the printer tray, so the page is built upright and no
// rotation is needed; the two tables then sit side by side in 62 mm halves with smaller fonts.
//   margin = left/right page margin · topMargin = where a table starts on every page after the first
//   bottomMargin = room kept for the balance line · detailX/addrMax = where the mobile / address text starts, how long it may be
const LAYOUT = {
  A4: { orientation: 'landscape', format: 'a4', margin: 10, topMargin: 18, bottomMargin: 25, title: 16, info: 10, head: 11, cell: 8,
        pad: 2, headPad: 2.5, balance: 12, note: 9, small: 8, detailX: 90, addrMax: 70 },
  A5: { orientation: 'portrait', format: 'a5', margin: 8, topMargin: 16, bottomMargin: 22, title: 14, info: 8.5, head: 10, cell: 7,
        pad: 1.5, headPad: 2, balance: 11, note: 8, small: 7, detailX: 70, addrMax: 34 },
};

// Wording of the two ledgers. Same layout, different words.
export const CUSTOMER_LABELS = { title: 'Customer Ledger', party: 'Customer', maal: 'Sales', jama: 'Payments', balance: 'Balance Receivable', advance: 'advance received', empty: '-' };
export const SUPPLIER_LABELS = { title: 'Supplier Ledger', party: 'Supplier', maal: 'Purchases', jama: 'Payments', balance: 'Balance Payable', advance: 'advance paid', empty: '—' };

/**
 * Ledger PDF (customer or supplier): the Maal table ("Sales" / "Purchases") on the left, the Jama table ("Payments") on the right.
 * `labels` sets the wording (CUSTOMER_LABELS by default) and `formatAmount` the number format (whole rupees by default;
 * the supplier ledger passes its own formatter because its figures are not part of the whole-rupee change).
 *
 * Both tables always START at the same height on page 1 and again at the same height on every
 * following page, so they read as one sheet. (jsPDF draws a second table on whatever page the first
 * one ended on — a long Sales list used to push "Payments" onto page 2 at a different height; the
 * second table is therefore started on page 1 explicitly and both share the same top margin.)
 *
 * @returns {{ pdfBase64: string, fileName: string, paper: 'A4'|'A5' }}
 */
export function generateLedgerPDF({
  buyer, slug, fromDate, toDate, maalData, jamaData, maalTotal, jamaTotal, grandTotal, formatDate, fileDate,
  labels = CUSTOMER_LABELS, formatAmount = formatWhole, paper: paperChoice,
}) {
  const paper = normalizePaper(paperChoice); // 'A5' unless the user ticked "Print on A4 paper"
  const L = LAYOUT[paper];
  const MARGIN = L.margin;
  const TOP_MARGIN = L.topMargin;
  const BOTTOM_MARGIN = L.bottomMargin;
  const doc = new jsPDF({ orientation: L.orientation, unit: 'mm', format: L.format });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const halfWidth = (pageWidth - MARGIN * 3) / 2;
  const leftX = MARGIN;
  const rightX = MARGIN + halfWidth + MARGIN;
  const black = [0, 0, 0];
  const darkGray = [60, 60, 60];
  const borderGray = [180, 180, 180];
  const white = [255, 255, 255];

  // Header
  doc.setFontSize(L.title);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...black);
  doc.text(labels.title, MARGIN, 15);
  doc.setFontSize(L.info);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...darkGray);
  doc.text(clipToWidth(doc, `${labels.party}: ${buyer.name || labels.empty}`, L.detailX - 4), MARGIN, 22);
  doc.text(`ID: ${slug}`, MARGIN, 27);
  if (buyer.mobile) doc.text(`Mobile: ${buyer.mobile}`, MARGIN + L.detailX, 22);
  // a long address is cut with "..." (never mid-word without a sign that something is missing)
  const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 3).trimEnd()}...` : text);
  if (buyer.address) doc.text(clipToWidth(doc, `Address: ${clip(buyer.address, L.addrMax)}`, pageWidth - MARGIN - (MARGIN + L.detailX)), MARGIN + L.detailX, 27);

  const dateRange = [fromDate, toDate].filter(Boolean).join(' to ');
  if (dateRange) {
    doc.setTextColor(...darkGray);
    doc.text(`Period: ${dateRange}`, MARGIN, 32);
  }
  const startY = dateRange ? 38 : 33;

  const tableStyle = {
    styles: { fontSize: L.cell, cellPadding: L.pad, overflow: 'linebreak', halign: 'center', valign: 'middle', textColor: black, lineColor: borderGray, lineWidth: 0.2, fillColor: white, font: 'helvetica' },
    headStyles: { fillColor: white, textColor: black, fontSize: L.cell, fontStyle: 'bold', cellPadding: L.headPad, halign: 'center', valign: 'middle', lineColor: borderGray, lineWidth: 0.2, font: 'helvetica' },
    footStyles: { fillColor: white, textColor: black, fontStyle: 'bold', halign: 'center', valign: 'middle', lineColor: borderGray, lineWidth: 0.2, font: 'helvetica' },
    alternateRowStyles: { fillColor: white },
    theme: 'grid',
  };

  const heading = (text, x, y) => {
    doc.setFontSize(L.head);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...black);
    doc.text(text, x, y);
  };
  // "(continued)" label above the table on pages 2, 3, …
  const continued = (title, x) => (data) => {
    if (data.pageNumber > 1) heading(`${title} (continued)`, x, TOP_MARGIN - 3);
  };

  // ─── Sales Table (Left) ───
  heading(labels.maal, leftX, startY);
  autoTable(doc, {
    ...tableStyle,
    startY: startY + 3,
    margin: { left: leftX, right: pageWidth - MARGIN - halfWidth, top: TOP_MARGIN, bottom: BOTTOM_MARGIN },
    tableWidth: halfWidth,
    head: [['Date', 'Invoice', 'Amount']],
    body: maalData.map((r) => [formatDate(r.maalDate), r.maalInvoiceNumber || '', formatAmount(r.maalAmount)]),
    foot: [['', 'Total', formatAmount(maalTotal)]],
    didDrawPage: continued(labels.maal, leftX),
  });

  // ─── Payments Table (Right) — started on PAGE 1, at the same height as the Sales table ───
  doc.setPage(1);
  heading(labels.jama, rightX, startY);
  autoTable(doc, {
    ...tableStyle,
    startY: startY + 3,
    margin: { left: rightX, right: MARGIN, top: TOP_MARGIN, bottom: BOTTOM_MARGIN },
    tableWidth: halfWidth,
    head: [['Date', 'Type', 'Amount']],
    body: jamaData.map((r) => [formatDate(r.jamaDate), r.jamaTxnType || '', formatAmount(r.jamaAmount)]),
    foot: [['', 'Total', formatAmount(jamaTotal)]],
    didDrawPage: continued(labels.jama, rightX),
  });

  // Balance footer — always on the LAST page, below both tables
  doc.setPage(doc.getNumberOfPages());
  const balanceY = pageHeight - 15;
  doc.setDrawColor(...borderGray);
  doc.line(MARGIN, balanceY - 5, pageWidth - MARGIN, balanceY - 5);
  doc.setFontSize(L.balance);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...black);
  // The figure is printed WITH its sign, the same digits as the balance card on the screen:
  //   more than zero  -> "Balance Receivable: 1,234"      (customer owes us / we owe the supplier)
  //   exactly zero    -> "Balance Clear: 0"
  //   below zero      -> "Balance Receivable: -533  (advance received)" — the other side has paid MORE than was
  //                      billed. It is not "clear": the minus sign and the note say who is ahead.
  const balanceText = formatAmount(grandTotal);
  const isZero = /^-?0([.,]0+)?$/.test(balanceText);
  const isAdvance = !isZero && grandTotal < 0;
  const balanceLine = isZero
    ? `Balance Clear: ${formatAmount(0)}`
    : `${labels.balance}: ${balanceText}`;
  doc.text(balanceLine, MARGIN, balanceY);
  if (isAdvance) {
    const lineWidth = doc.getTextWidth(balanceLine); // measured while the line's own font is still set
    doc.setFontSize(L.note);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...darkGray);
    doc.text(`(${labels.advance})`, MARGIN + lineWidth + 3, balanceY);
  }
  doc.setFontSize(L.small);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...darkGray);
  doc.text(`Generated on ${formatDMY(getLocalDateString())}`, pageWidth - MARGIN, balanceY, { align: 'right' });

  const pdfBase64 = doc.output('datauristring').split(',')[1];
  const safeName = (buyer.name || slug || '').replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const fileName = `Ledger_${safeName}_${fileDate}`;
  return { pdfBase64, fileName, paper };
}
