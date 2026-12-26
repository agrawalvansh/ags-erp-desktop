import jsPDF from 'jspdf';
import { normalizePaper } from '../../utils/paper';
import autoTable from 'jspdf-autotable';
import { NotoSansDevanagariBase64 } from '../../assets/fonts/NotoSansDevanagari';
import { formatAmount } from '../../../shared/invoiceTotals';
import { formatDMY } from '../../utils/dateUtils';
import { createPdfPaginator, drawWrappedText } from '../../utils/pdfLayout';

/**
 * Format a number with Indian comma notation: 12,34,567
 */
const formatIndian = (num) => {
  const n = Number(num);
  if (isNaN(n)) return '0';
  return n.toLocaleString('en-IN');
};

/**
 * Format a number: integer → no decimals, otherwise 2–3 decimals
 * (same helper as the screen, so printed figures show exactly what the screen shows)
 */
const fmtNum = (value) => formatAmount(parseFloat(value) || 0);

/**
 * Format quantity: integer → no decimals, otherwise 3 decimals
 */
const fmtQty = (val) => {
  const n = parseFloat(val) || 0;
  if (Number.isInteger(n)) return n.toString();
  return n.toFixed(3);
};

/**
 * Format date to DD/MM/YYYY
 */
const fmtDate = formatDMY;

/**
 * Register Devanagari font with a jsPDF doc instance.
 */
function registerDevanagariFont(doc) {
  try {
    doc.addFileToVFS('NotoSansDevanagari.ttf', NotoSansDevanagariBase64);
    doc.addFont('NotoSansDevanagari.ttf', 'NotoSansDevanagari', 'normal');
    return true;
  } catch (e) {
    console.error('Failed to register Devanagari font:', e);
    return false;
  }
}

// ─── Paper layouts (millimetres; font sizes in points). A4 = the original values. A5 (148 mm wide) is the default
// and has its own hard-coded values: smaller margins and fonts, narrower fixed columns (the Product column takes the rest).
const LAYOUT = {
  A4: { format: 'a4', margin: 14, title: 16, small: 8, caption: 10, body: 9, big: 11, pad: 2, headPad: 2.5, detailBlock: 62, totalsBlock: 72,
        cols: { sno: 8, size: 20, qty: 16, unit: 14, rate: 22, amount: 26 } },
  A5: { format: 'a5', margin: 8, title: 14, small: 7, caption: 9, body: 8, big: 10, pad: 1.5, headPad: 2, detailBlock: 52, totalsBlock: 62,
        cols: { sno: 6, size: 15, qty: 13, unit: 10, rate: 17, amount: 20 } },
};

/**
 * Generate a professional B&W invoice PDF.
 * Returns { pdfBase64, fileName }
 */
export function generateInvoicePDF(data) {
  const {
    invoiceNo, invoiceDate, buyer, customerId, address, mobileNo,
    invoiceItems, total,
    packing, freight, riksha, roundOff, grandTotal,
    remark, paymentAmount, paymentType,
    payments: paymentsList, totalPaid: tPaid, balanceDue: bDue,
    printMarathi, marathiNames,
    isPrivateNote
  } = data;

  const paper = normalizePaper(data.paper); // 'A5' unless the user ticked "Print on A4 paper"
  const L = LAYOUT[paper];
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: L.format });
  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm for A4
  const margin = L.margin;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  // ─── Colors (B&W only) ───
  const black = [0, 0, 0];
  const darkGray = [60, 60, 60];
  const medGray = [120, 120, 120];
  const borderGray = [180, 180, 180];
  const white = [255, 255, 255];

  // ─── Register Devanagari font if needed ───
  let hasDevanagari = false;
  if (printMarathi) {
    hasDevanagari = registerDevanagariFont(doc);
  }

  // Helper: set font (uses Devanagari for Marathi product names)
  const setDefaultFont = (style = 'normal') => {
    doc.setFont('helvetica', style);
  };

  // ─── HEADER ───
  y = 12;

  // Title centered
  setDefaultFont('bold');
  doc.setFontSize(L.title);
  doc.setTextColor(...black);
  doc.text('ESTIMATE', pageWidth / 2, y + 3, { align: 'center' });

  y += 10;

  // ─── Side-by-side: Customer (left) | Invoice Details (extreme right) ───
  const leftColX = margin;
  // Right block: push to extreme right. Values right-align to right margin.
  const rightBlockWidth = L.detailBlock;
  const rightColX = pageWidth - margin - rightBlockWidth;
  const rightValX = pageWidth - margin; // values right-aligned here
  let leftY = y;
  let rightY = y;

  // LEFT: To (the customer)
  setDefaultFont('bold');
  doc.setFontSize(L.caption);   // same size and colour as "ESTIMATE DETAILS" and as the Quick Sale captions (bigger and black since 2.8.0)
  doc.setTextColor(...black);
  doc.text('TO', leftColX, leftY);
  leftY += 4;

  setDefaultFont('bold');
  doc.setFontSize(L.big);
  doc.setTextColor(...black);
  leftY = drawWrappedText(doc, buyer || 'Walk-in Customer', leftColX, leftY, rightColX - leftColX - 5, 4.5);

  setDefaultFont('normal');
  doc.setFontSize(L.body);
  doc.setTextColor(...darkGray);

  if (address && address.trim()) {
    leftY = drawWrappedText(doc, address.trim(), leftColX, leftY, rightColX - leftColX - 5, 3.5);
  }

  if (mobileNo && mobileNo.trim()) {
    doc.text(`Mobile: ${mobileNo.trim()}`, leftColX, leftY);
    leftY += 3.5;
  }

  // RIGHT: Invoice Details (extreme right, values right-aligned)
  setDefaultFont('bold');
  doc.setFontSize(L.caption);
  doc.setTextColor(...black);
  doc.text('ESTIMATE DETAILS', rightValX, rightY, { align: 'right' });
  rightY += 5;

  const drawDetailRow = (label, value) => {
    setDefaultFont('normal');
    doc.setFontSize(L.body);
    doc.setTextColor(...darkGray);
    doc.text(label, rightColX, rightY);
    setDefaultFont('bold');
    doc.setTextColor(...black);
    doc.text(String(value || ''), rightValX, rightY, { align: 'right' });
    rightY += 4.5;
  };

  drawDetailRow('Estimate No:', invoiceNo);
  drawDetailRow('Date:', fmtDate(invoiceDate));
  if (customerId) {
    drawDetailRow('Customer ID:', customerId);
  }

  y = Math.max(leftY, rightY) + 4;

  // ─── ITEMS TABLE (B&W grid) ───
  const tableColumns = [
    { header: '#', dataKey: 'sno' },
    { header: 'Product', dataKey: 'product' },
    { header: 'Size', dataKey: 'size' },
    { header: 'Qty', dataKey: 'qty' },
    { header: 'Unit', dataKey: 'unit' },
    { header: 'Rate', dataKey: 'rate' },
    { header: 'Amount', dataKey: 'amount' },
  ];

  const tableRows = invoiceItems.map((item, index) => {
    let productName = item.productName || '';
    if (printMarathi && marathiNames) {
      const code = item.marathiKey || item.code || item.product_code;
      if (code && marathiNames[code]) {
        productName = marathiNames[code];
      }
    }
    return {
      sno: String(index + 1),
      product: productName,
      size: item.size || '-',
      qty: fmtQty(item.quantity),
      unit: item.packingType || '',
      rate: fmtNum(item.sellingPrice),
      amount: fmtNum(item.amount),
    };
  });

  // Determine if any row has Marathi text (Devanagari characters)
  const hasMarathiRows = printMarathi && hasDevanagari;

  autoTable(doc, {
    startY: y,
    head: [tableColumns.map(c => c.header)],
    body: tableRows.map(r => tableColumns.map(c => r[c.dataKey])),
    theme: 'grid',
    headStyles: {
      fillColor: white,
      textColor: black,
      fontSize: L.small,
      fontStyle: 'bold',
      cellPadding: L.headPad,
      halign: 'center',
      valign: 'middle',
      lineColor: borderGray,
      lineWidth: 0.2,
      font: 'helvetica',
    },
    styles: {
      fontSize: L.body,
      cellPadding: L.pad,
      overflow: 'linebreak',
      valign: 'middle',
      textColor: black,
      lineColor: borderGray,
      lineWidth: 0.2,
      fillColor: white,
      font: hasMarathiRows ? 'NotoSansDevanagari' : 'helvetica',
    },
    alternateRowStyles: {
      fillColor: white,
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: L.cols.sno, font: 'helvetica' },
      1: { halign: 'left', cellWidth: 'auto' },   // Product — uses Marathi font if needed
      2: { halign: 'center', cellWidth: L.cols.size, font: 'helvetica' },
      3: { halign: 'center', cellWidth: L.cols.qty, font: 'helvetica' },
      4: { halign: 'center', cellWidth: L.cols.unit, font: 'helvetica' },
      5: { halign: 'center', cellWidth: L.cols.rate, font: 'helvetica' },
      6: { halign: 'center', cellWidth: L.cols.amount, font: 'helvetica' },
    },
    margin: { left: margin, right: margin },
    tableWidth: contentWidth,
    // Use Marathi font only for the Product column (column index 1)
    didParseCell: (hookData) => {
      if (hasMarathiRows && hookData.section === 'body' && hookData.column.index === 1) {
        hookData.cell.styles.font = 'NotoSansDevanagari';
      }
      // Keep header always in helvetica and center-aligned
      if (hookData.section === 'head') {
        hookData.cell.styles.font = 'helvetica';
        hookData.cell.styles.halign = 'center';
      }
      // Keep number columns in helvetica
      if (hookData.section === 'body' && hookData.column.index !== 1) {
        hookData.cell.styles.font = 'helvetica';
      }
    },
  });

  y = doc.lastAutoTable.finalY + 6;

  // ─── BOTTOM SECTION: Note/Remark (left) + Totals (right) side-by-side ───
  const totalsBlockWidth = L.totalsBlock;
  const totalsLabelX = pageWidth - margin - totalsBlockWidth;
  const totalsValueX = pageWidth - margin;
  // Move the entire note + totals section together to the next page when it fits on one page
  // instead of stranding "NOTE:" or splitting the two columns across extra blank pages.
  const { bottomLimit, moveWholeBlockIfNeeded, ensureRoom: baseEnsureRoom } = createPdfPaginator(doc, margin);
  const ensureRoom = (yNow, need, pageState) => baseEnsureRoom(yNow, need, pageState);

  const hasRemark = Boolean(remark && remark.trim() && !isPrivateNote);
  let remarkLines = [];
  if (hasRemark) {
    setDefaultFont('normal');
    doc.setFontSize(L.body);
    remarkLines = doc.splitTextToSize(remark.trim(), totalsLabelX - margin - 10);
  }
  const packingVal = parseFloat(packing || 0);
  const freightVal = parseFloat(freight || 0);
  const rikshaVal = parseFloat(riksha || 0);
  const paymentsArr = paymentsList && paymentsList.length > 0 ? paymentsList : [];
  const payAmt = parseFloat(paymentAmount || 0);

  const noteHeight = remarkLines.length > 0 ? 4 + remarkLines.length * 3.5 : 0;
  let totalsHeight = 4.5
    + (packingVal > 0 ? 4.5 : 0)
    + (freightVal > 0 ? 4.5 : 0)
    + (rikshaVal > 0 ? 4.5 : 0)
    + (roundOff !== 0 ? 4.5 : 0)
    + 1 + 6;
  if (paymentsArr.length > 0) {
    totalsHeight += 1 + paymentsArr.length * 4.5 + 5;
  } else if (payAmt > 0) {
    totalsHeight += 1 + 4.5 + (grandTotal - payAmt >= 0 ? 5 : 0);
  } else {
    totalsHeight += 1 + 4.5;
  }

  y = moveWholeBlockIfNeeded(y, Math.max(noteHeight, totalsHeight));
  if (y + Math.max(remarkLines.length > 0 ? 7.5 : 0, 4.5) > bottomLimit) {
    doc.addPage();
    y = margin + 4;
  }

  const bottomStartPage = doc.getCurrentPageInfo().pageNumber;
  const bottomStartY = y;

  // LEFT SIDE: Note/Remark (skip if private note is checked)
  if (remarkLines.length > 0) {
    const remarkPage = { page: bottomStartPage };
    let remarkY = bottomStartY;
    remarkY = ensureRoom(remarkY, 7.5, remarkPage);
    setDefaultFont('bold');
    doc.setFontSize(L.small);
    doc.setTextColor(...medGray);
    doc.text('NOTE:', margin, remarkY);
    setDefaultFont('normal');
    doc.setFontSize(L.body);
    doc.setTextColor(...black);
    remarkY += 4;
    remarkLines.forEach((line) => {
      remarkY = ensureRoom(remarkY, 3.5, remarkPage);
      doc.text(line, margin, remarkY);
      remarkY += 3.5;
    });
  }

  // RIGHT SIDE: Totals (start on the same page as NOTE:, sharing pages if multi-page)
  doc.setPage(bottomStartPage);
  const totalsPage = { page: bottomStartPage };
  let totalsY = bottomStartY;
  const drawTotalRow = (label, value, opts = {}) => {
    const { bold, large } = opts;
    totalsY = ensureRoom(totalsY, large ? 6 : 4.5, totalsPage);
    setDefaultFont(bold ? 'bold' : 'normal');
    doc.setFontSize(large ? L.big : L.body);
    doc.setTextColor(...darkGray);
    doc.text(label, totalsLabelX, totalsY);
    doc.setTextColor(...black);
    setDefaultFont(bold ? 'bold' : 'normal');
    doc.text(value, totalsValueX, totalsY, { align: 'right' });
    totalsY += large ? 6 : 4.5;
  };

  // Subtotal
  drawTotalRow('Subtotal', `Rs. ${fmtNum(total)}`);

  // Conditional charges
  if (packingVal > 0) drawTotalRow('Packing Charges', `Rs. ${fmtNum(packingVal)}`);
  if (freightVal > 0) drawTotalRow('Freight / Delivery', `Rs. ${fmtNum(freightVal)}`);
  if (rikshaVal > 0) drawTotalRow('Riksha Charges', `Rs. ${fmtNum(rikshaVal)}`);

  // Round off
  if (roundOff !== 0) {
    drawTotalRow('Round Off', `Rs. ${roundOff > 0 ? '+' : ''}${formatAmount(roundOff)}`);
  }

  // Grand Total
  totalsY += 1;
  drawTotalRow('Grand Total', `Rs. ${formatIndian(grandTotal)}`, { bold: true, large: true });

  // Payment / Balance — multi-payment support
  if (paymentsArr.length > 0) {
    // Multi-payment: show each entry
    totalsY += 1;
    paymentsArr.forEach(pay => {
      const label = pay.remark || pay.payment_type || 'Payment';
      const dateStr = pay.payment_date ? ` (${fmtDate(pay.payment_date)})` : '';
      drawTotalRow(`${label}${dateStr}`, `- Rs. ${fmtNum(pay.payment_amount)}`);
    });
    const bal = bDue != null ? bDue : (grandTotal - (tPaid || 0));
    if (bal > 0) {
      drawTotalRow('Pending', `Rs. ${formatIndian(bal)}`, { bold: true });
    } else {
      totalsY = ensureRoom(totalsY, 5, totalsPage);
      setDefaultFont('bold');
      doc.setFontSize(L.body);
      doc.setTextColor(...black);
      doc.text('PAID IN FULL', totalsValueX, totalsY, { align: 'right' });
      totalsY += 5;
    }
  } else if (payAmt > 0) {
    // Fallback: single payment (create flow before save)
    totalsY += 1;
    drawTotalRow(`Paid (${paymentType})`, `- Rs. ${fmtNum(payAmt)}`);
    const balance = grandTotal - payAmt;
    if (balance > 0) {
      drawTotalRow('Pending', `Rs. ${formatIndian(balance)}`, { bold: true });
    } else if (balance === 0) {
      totalsY = ensureRoom(totalsY, 5, totalsPage);
      setDefaultFont('bold');
      doc.setFontSize(L.body);
      doc.setTextColor(...black);
      doc.text('PAID IN FULL', totalsValueX, totalsY, { align: 'right' });
      totalsY += 5;
    }
  } else {
    // No payments: always show Pending = Grand Total (or 0 if grand total is 0)
    totalsY += 1;
    drawTotalRow('Pending', `Rs. ${formatIndian(grandTotal)}`, { bold: true });
  }

  doc.setPage(doc.getNumberOfPages());
  y = Math.max(y, totalsY) + 5;

  // ─── Return PDF data for caller to handle ───
  const pdfBase64 = doc.output('datauristring').split(',')[1];
  const safeBuyer = (buyer || '').replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const fileName = safeBuyer && invoiceNo
    ? `${safeBuyer} - ${invoiceNo}`
    : `Estimate - ${invoiceNo || 'draft'}`;

  return { pdfBase64, fileName, paper };
}
