import jsPDF from 'jspdf';
import { normalizePaper } from '../../utils/paper';
import autoTable from 'jspdf-autotable';
import { NotoSansDevanagariBase64 } from '../../assets/fonts/NotoSansDevanagari';
import { formatWhole, formatRate } from '../../utils/formatMoney';
import { formatDMY } from '../../utils/dateUtils';
import { createPdfPaginator, drawWrappedText } from '../../utils/pdfLayout';

// ─── Formatting helpers ───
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
  A4: { format: 'a4', margin: 14, title: 16, small: 8, body: 9, big: 11, count: 10, pad: 2, headPad: 2.5, detailBlock: 62, labelGap: 22,
        cols: { sno: 8, size: 18, qty: 14, price: 22, unit: 14, remark: 36 } },
  A5: { format: 'a5', margin: 8, title: 14, small: 7, body: 8, big: 10, count: 9, pad: 1.5, headPad: 2, detailBlock: 52, labelGap: 18,
        cols: { sno: 6, size: 14, qty: 12, price: 15, unit: 10, remark: 28 } },
};

/**
 * Generate a professional B&W Order PDF (works for both Customer & Supplier orders).
 * Returns { pdfBase64, fileName }
 *
 * @param {Object} data
 * @param {string} data.orderType - 'Customer Order' or 'Supplier Order'
 * @param {string} data.orderId
 * @param {string} data.orderDate
 * @param {string} data.partyName - customer/supplier name
 * @param {string} data.mobileNo
 * @param {string} data.address
 * @param {string} data.status
 * @param {string} data.remark
 * @param {Array}  data.orderItems - [{productName, size, quantity, packingType, costPrice, itemRemark}]
 * @param {boolean} data.printMarathi
 * @param {Object}  data.marathiNames - {code: marathiName}
 */
export function generateOrderPDF(data) {
  const {
    orderType, orderId, orderDate, partyName, mobileNo, address,
    status, remark, orderItems,
    printMarathi, marathiNames,
    paymentAmount, paymentType, paymentDate
  } = data;

  const paper = normalizePaper(data.paper); // 'A5' unless A4 was chosen in the print dialog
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
  doc.text(orderType.toUpperCase(), pageWidth / 2, y + 3, { align: 'center' });
  y += 10;

  // ─── Two-column layout: Party info (left) + Order details (right) ───
  const leftX = margin;
  const rightValX = pageWidth - margin;
  const rightLabelX = pageWidth - margin - L.detailBlock;

  // LEFT: Party details
  let leftY = y;
  setDefaultFont('bold');
  doc.setFontSize(L.small);
  doc.setTextColor(...medGray);
  doc.text(orderType.includes('Customer') ? 'CUSTOMER DETAILS' : 'SUPPLIER DETAILS', leftX, leftY);
  leftY += 5;

  const leftValMaxW = rightLabelX - (leftX + L.labelGap) - 4;
  const drawLeftRow = (label, value) => {
    if (!value) return;
    setDefaultFont('normal');
    doc.setFontSize(L.body);
    doc.setTextColor(...darkGray);
    doc.text(`${label}:`, leftX, leftY);
    setDefaultFont('bold');
    doc.setTextColor(...black);
    leftY = drawWrappedText(doc, String(value), leftX + L.labelGap, leftY, leftValMaxW, 4.5);
  };

  drawLeftRow('Name', partyName);
  if (mobileNo) drawLeftRow('Mobile', mobileNo);
  if (address) drawLeftRow('Address', address);

  // RIGHT: Order details
  let rightY = y;
  setDefaultFont('bold');
  doc.setFontSize(L.small);
  doc.setTextColor(...medGray);
  doc.text('ORDER DETAILS', rightValX, rightY, { align: 'right' });
  rightY += 5;

  const drawRightRow = (label, value) => {
    setDefaultFont('normal');
    doc.setFontSize(L.body);
    doc.setTextColor(...darkGray);
    doc.text(label, rightLabelX, rightY);
    setDefaultFont('bold');
    doc.setTextColor(...black);
    doc.text(String(value || ''), rightValX, rightY, { align: 'right' });
    rightY += 4.5;
  };

  drawRightRow('Order No:', orderId);
  drawRightRow('Date:', fmtDate(orderDate));
  if (status) drawRightRow('Status:', status);

  y = Math.max(leftY, rightY) + 4;

  // ─── ITEMS TABLE ───
  const isCustomerOrder = orderType === 'Customer Order';
  const priceHeader = isCustomerOrder ? 'Rate' : 'Price';
  const priceKey = isCustomerOrder ? 'sellingPrice' : 'costPrice';

  const tableColumns = [
    { header: '#', dataKey: 'sno' },
    { header: 'Product', dataKey: 'product' },
    { header: 'Size', dataKey: 'size' },
    { header: 'Qty', dataKey: 'qty' },
    { header: priceHeader, dataKey: priceKey },
    { header: 'Unit', dataKey: 'unit' },
    { header: 'Remark', dataKey: 'remark' },
  ];

  const fmtPrice = (val) => {
    const n = parseFloat(val);
    if (!n && n !== 0) return '-';
    return formatRate(n);   // the order price is a rate: printed exactly (CHG-027)
  };

  const tableRows = orderItems.map((item, index) => {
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
      sellingPrice: item.sellingPrice ? fmtPrice(item.sellingPrice) : '-',
      costPrice: item.costPrice ? fmtPrice(item.costPrice) : '-',
      unit: item.packingType || '',
      remark: item.itemRemark || '',
    };
  });

  const hasMarathiRows = printMarathi && hasDevanagari;

  // Column styles — 7 columns with price column
  const colStyles = {
    0: { halign: 'center', cellWidth: L.cols.sno, font: 'helvetica' },
    1: { halign: 'left', cellWidth: 'auto' },
    2: { halign: 'center', cellWidth: L.cols.size, font: 'helvetica' },
    3: { halign: 'center', cellWidth: L.cols.qty, font: 'helvetica' },
    4: { halign: 'center', cellWidth: L.cols.price, font: 'helvetica' },
    5: { halign: 'center', cellWidth: L.cols.unit, font: 'helvetica' },
    6: { halign: 'left', cellWidth: L.cols.remark, font: 'helvetica' },
  };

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
    alternateRowStyles: { fillColor: white },
    columnStyles: colStyles,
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

  const { ensureRoom, moveWholeBlockIfNeeded } = createPdfPaginator(doc, margin);

  // ─── REMARK ───
  if (remark && remark.trim()) {
    setDefaultFont('normal');
    doc.setFontSize(L.body);
    const remarkLines = doc.splitTextToSize(remark.trim(), contentWidth - 15);
    const noteHeight = 4 + remarkLines.length * 3.5;
    y = moveWholeBlockIfNeeded(y, noteHeight);
    y = ensureRoom(y, 7.5);
    setDefaultFont('bold');
    doc.setFontSize(L.small);
    doc.setTextColor(...medGray);
    doc.text('NOTE:', margin, y);
    setDefaultFont('normal');
    doc.setFontSize(L.body);
    doc.setTextColor(...black);
    let remarkY = y + 4;
    remarkLines.forEach((line) => {
      remarkY = ensureRoom(remarkY, 3.5);
      doc.text(line, margin, remarkY);
      remarkY += 3.5;
    });
    y = remarkY + 2; // advance y past the remark block
  }

  // ─── Total items count + Advance payment ───
  const totalQty = orderItems.reduce((sum, item) => sum + (parseFloat(item.quantity) || 0), 0);
  const advance = parseFloat(paymentAmount) || 0;
  const totalCountX = pageWidth - margin;
  // Keep Total Items and Advance together on the next page when they don't fit at the bottom
  // (the Advance row sits ADV_OFFSET below the Total line and needs ADV_NEED mm itself: ONE set of numbers for both checks)
  const ADV_OFFSET = 11, ADV_NEED = 12;
  y = moveWholeBlockIfNeeded(y, advance > 0 ? ADV_OFFSET + ADV_NEED : 6);
  y = ensureRoom(y, 6);
  setDefaultFont('bold');
  doc.setFontSize(L.count);
  doc.setTextColor(...black);
  doc.text(`Total Items: ${orderItems.length}  |  Total Qty: ${fmtQty(totalQty)}`, totalCountX, y + 2, { align: 'right' });

  // ─── Advance payment: money received from the customer / paid to the supplier with this order ───
  if (advance > 0) {
    let ay = ensureRoom(y + ADV_OFFSET, ADV_NEED);
    const labelX = pageWidth - margin - L.detailBlock;
    setDefaultFont('normal');
    doc.setFontSize(L.body);
    doc.setTextColor(...darkGray);
    doc.text(isCustomerOrder ? 'Advance Received' : 'Advance Paid', labelX, ay);
    setDefaultFont('bold');
    doc.setFontSize(L.big);
    doc.setTextColor(...black);
    doc.text(`Rs. ${formatWhole(advance)}`, totalCountX, ay, { align: 'right' });
    const detail = [paymentType, fmtDate(paymentDate)].filter(Boolean).join('  |  ');
    if (detail) {
      setDefaultFont('normal');
      doc.setFontSize(L.small);
      doc.setTextColor(...medGray);
      doc.text(detail, totalCountX, ay + 5, { align: 'right' });
    }
  }

  // ─── Return PDF data ───
  const pdfBase64 = doc.output('datauristring').split(',')[1];
  const safeParty = (partyName || '').replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const fileName = safeParty && orderId
    ? `${safeParty} - ${orderId}`
    : `Order - ${orderId || 'draft'}`;

  return { pdfBase64, fileName, paper };
}
