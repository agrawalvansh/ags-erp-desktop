import jsPDF from 'jspdf';
import { normalizePaper } from '../../utils/paper';
import autoTable from 'jspdf-autotable';
import { NotoSansDevanagariBase64 } from '../../assets/fonts/NotoSansDevanagari';
import { formatAmount } from '../../../shared/invoiceTotals';
import { formatDMY } from '../../utils/dateUtils';
import { createPdfPaginator, drawWrappedText, clipToWidth } from '../../utils/pdfLayout';

// ─── Formatting helpers ───
const formatIndian = (num) => {
  const n = Number(num);
  if (isNaN(n)) return '0';
  return n.toLocaleString('en-IN');
};

// same helper as the screen: whole numbers plain, otherwise 2-3 decimals
const fmtNum = (value) => formatAmount(parseFloat(value) || 0);

const fmtQty = (val) => {
  const n = parseFloat(val) || 0;
  if (Number.isInteger(n)) return n.toString();
  return n.toFixed(3);
};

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
 * Generate a professional B&W Quick Sale PDF.
 * Returns { pdfBase64, fileName }
 */
export function generateQuickSalePDF(data) {
  const {
    qsId, saleDate, invoiceItems, total,
    roundOff, grandTotal, remark,
    printMarathi, marathiNames,
    isPrivateNote,
    customerName, customerMobile, customerAddress
  } = data;

  const paper = normalizePaper(data.paper); // 'A5' unless the user ticked "Print on A4 paper"
  const L = LAYOUT[paper];
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: L.format });
  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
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

  const setDefaultFont = (style = 'normal') => {
    doc.setFont('helvetica', style);
  };

  // ─── HEADER ───
  y = 12;

  // Title centered
  setDefaultFont('bold');
  doc.setFontSize(L.title);
  doc.setTextColor(...black);
  doc.text('QUICK SALE', pageWidth / 2, y + 3, { align: 'center' });

  y += 10;

  // ─── Customer (left, optional) | Sale details (right) — the same arrangement as the invoice ───
  const rightValX = pageWidth - margin;
  const rightLabelX = pageWidth - margin - L.detailBlock;
  let rightY = y;

  // LEFT: BILL TO — only when the user typed at least one of name / mobile / address; otherwise nothing is drawn
  // and the header is exactly what it was before these fields existed.
  const custName = String(customerName || '').trim();
  const custMobile = String(customerMobile || '').trim();
  const custAddress = String(customerAddress || '').trim();
  const leftColX = margin;
  const leftMaxWidth = rightLabelX - leftColX - 5;
  let leftY = y;
  if (custName || custMobile || custAddress) {
    setDefaultFont('bold');
    doc.setFontSize(L.caption);   // same size and colour as "QS DETAILS" (both bigger and black since 2.8.0)
    doc.setTextColor(...black);
    doc.text('BILL TO', leftColX, leftY);
    leftY += 4;

    if (custName) {
      setDefaultFont('bold');
      doc.setFontSize(L.big);
      doc.setTextColor(...black);
      leftY = drawWrappedText(doc, custName, leftColX, leftY, leftMaxWidth, 4.5);
    }

    setDefaultFont('normal');
    doc.setFontSize(L.body);
    doc.setTextColor(...darkGray);
    if (custAddress) leftY = drawWrappedText(doc, custAddress, leftColX, leftY, leftMaxWidth, 3.5);
    if (custMobile) {
      doc.text(clipToWidth(doc, `Mobile: ${custMobile}`, leftMaxWidth), leftColX, leftY);
      leftY += 3.5;
    }
  }

  setDefaultFont('bold');
  doc.setFontSize(L.caption);
  doc.setTextColor(...black);
  doc.text('QS DETAILS', rightValX, rightY, { align: 'right' });
  rightY += 5;

  const drawDetailRow = (label, value) => {
    setDefaultFont('normal');
    doc.setFontSize(L.body);
    doc.setTextColor(...darkGray);
    doc.text(label, rightLabelX, rightY);
    setDefaultFont('bold');
    doc.setTextColor(...black);
    doc.text(String(value || ''), rightValX, rightY, { align: 'right' });
    rightY += 4.5;
  };

  drawDetailRow('QS Number:', qsId);
  drawDetailRow('Date:', fmtDate(saleDate));

  y = Math.max(leftY, rightY) + 4;

  // ─── ITEMS TABLE ───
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
      const code = item.code || item.product_code;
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
      1: { halign: 'left', cellWidth: 'auto' },
      2: { halign: 'center', cellWidth: L.cols.size, font: 'helvetica' },
      3: { halign: 'center', cellWidth: L.cols.qty, font: 'helvetica' },
      4: { halign: 'center', cellWidth: L.cols.unit, font: 'helvetica' },
      5: { halign: 'center', cellWidth: L.cols.rate, font: 'helvetica' },
      6: { halign: 'center', cellWidth: L.cols.amount, font: 'helvetica' },
    },
    margin: { left: margin, right: margin },
    tableWidth: contentWidth,
    didParseCell: (hookData) => {
      if (hasMarathiRows && hookData.section === 'body' && hookData.column.index === 1) {
        hookData.cell.styles.font = 'NotoSansDevanagari';
      }
      if (hookData.section === 'head') {
        hookData.cell.styles.font = 'helvetica';
        hookData.cell.styles.halign = 'center';
      }
      if (hookData.section === 'body' && hookData.column.index !== 1) {
        hookData.cell.styles.font = 'helvetica';
      }
    },
  });

  y = doc.lastAutoTable.finalY + 6;

  // ─── BOTTOM SECTION: Remark (left) + Totals (right) ───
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
  const noteHeight = remarkLines.length > 0 ? 4 + remarkLines.length * 3.5 : 0;
  const totalsHeight = 4.5 + (roundOff !== 0 ? 4.5 : 0) + 1 + 6;
  const blockHeight = Math.max(noteHeight, totalsHeight);

  y = moveWholeBlockIfNeeded(y, blockHeight);
  if (y + Math.max(remarkLines.length > 0 ? 7.5 : 0, 4.5) > bottomLimit) {
    doc.addPage();
    y = margin + 4;
  }

  const bottomStartPage = doc.getCurrentPageInfo().pageNumber;
  const bottomStartY = y;

  // LEFT: Remark (skip if private note is checked)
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

  // RIGHT: Totals (start on the same page as NOTE:, sharing pages if multi-page)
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

  drawTotalRow('Subtotal', `Rs. ${fmtNum(total)}`);

  if (roundOff !== 0) {
    drawTotalRow('Round Off', `Rs. ${roundOff > 0 ? '+' : ''}${formatAmount(roundOff)}`);
  }

  totalsY += 1;
  drawTotalRow('Grand Total', `Rs. ${formatIndian(grandTotal)}`, { bold: true, large: true });

  doc.setPage(doc.getNumberOfPages());
  y = Math.max(y, totalsY) + 5;

  // ─── Return PDF data ───
  const pdfBase64 = doc.output('datauristring').split(',')[1];
  const fileName = qsId ? `Quick Sale - ${qsId}` : 'Quick Sale';

  return { pdfBase64, fileName, paper };
}
