import jsPDF from 'jspdf';
import { normalizePaper } from '../../utils/paper';
import autoTable from 'jspdf-autotable';
import { getLocalDateString, formatDMY } from '../../utils/dateUtils';
import { formatRate } from '../../utils/formatMoney';
import { createPdfPaginator } from '../../utils/pdfLayout';

/**
 * Format date to DD/MM/YYYY
 */
const fmtDate = formatDMY;

/**
 * Format ISO date to short readable: "13 Jun 25"
 */


// ─── Paper layouts (millimetres; font sizes in points). A4 = the original values. A5 (148 mm wide) is the default
// and has its own hard-coded values: smaller margins and fonts, narrower fixed columns (the Product column takes the rest).
const LAYOUT = {
  A4: { format: 'a4', margin: 14, title: 16, small: 8, body: 9, big: 11, pad: 2, headPad: 2.5, detailBlock: 62,
        cols: { sno: 10, size: 20, unit: 16, costWith: 28, sellWith: 28, updWith: 24, sellWithout: 30, updWithout: 24 } },
  A5: { format: 'a5', margin: 8, title: 14, small: 7, body: 8, big: 10, pad: 1.5, headPad: 2, detailBlock: 52,
        cols: { sno: 8, size: 15, unit: 12, costWith: 19, sellWith: 20, updWith: 20, sellWithout: 24, updWithout: 22 } },
};

/**
 * Generate a professional B&W Price List PDF.
 * Returns { pdfBase64, fileName }
 *
 * @param {Object} data
 * @param {Array}  data.products       - [{productName, code, size, costPrice, sellingPrice, packingType, updatedAt}]
 * @param {boolean} data.includeCostPrice - Whether to include cost price column
 */
export function generatePriceListPDF(data) {
  const { products, includeCostPrice = false } = data;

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

  const setDefaultFont = (style = 'normal') => {
    doc.setFont('helvetica', style);
  };

  // ─── HEADER ───
  y = 12;

  // Title centered
  setDefaultFont('bold');
  doc.setFontSize(L.title);
  doc.setTextColor(...black);
  doc.text('PRICE LIST', pageWidth / 2, y + 3, { align: 'center' });

  y += 10;

  // ─── Subtitle: date + product count ───
  const rightValX = pageWidth - margin;
  const rightLabelX = pageWidth - margin - L.detailBlock;
  let rightY = y;

  setDefaultFont('bold');
  doc.setFontSize(L.small);
  doc.setTextColor(...medGray);
  doc.text('CATALOG DETAILS', rightValX, rightY, { align: 'right' });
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

  drawDetailRow('Date:', fmtDate(getLocalDateString()));
  drawDetailRow('Total Products:', String(products.length));

  y = rightY + 4;

  // ─── ITEMS TABLE ───
  const tableColumns = [
    { header: '#', dataKey: 'sno' },
    { header: 'Product', dataKey: 'product' },
    { header: 'Size', dataKey: 'size' },
    { header: 'Unit', dataKey: 'unit' },
    ...(includeCostPrice ? [{ header: 'Cost Price', dataKey: 'costPrice' }] : []),
    { header: 'Selling Price', dataKey: 'sellingPrice' },
    { header: 'Price Updated', dataKey: 'updatedAt' },
  ];

  const tableRows = products.map((item, index) => ({
    sno: String(index + 1),
    product: item.productName || '',
    size: item.size || '-',
    unit: item.packingType || '',
    // prices are rates: printed exactly (4.5 -> 4.50), never rounded (CHG-027)
    costPrice: formatRate(item.costPrice),
    sellingPrice: formatRate(item.sellingPrice),
    updatedAt: fmtDate(item.updatedAt),
  }));

  const columnStyles = {
    0: { halign: 'center', cellWidth: L.cols.sno, font: 'helvetica' },  // #
    1: { halign: 'left', cellWidth: 'auto', font: 'helvetica' },  // Product
    2: { halign: 'center', cellWidth: L.cols.size, font: 'helvetica' },  // Size
    3: { halign: 'center', cellWidth: L.cols.unit, font: 'helvetica' },  // Unit
  };

  if (includeCostPrice) {
    columnStyles[4] = { halign: 'center', cellWidth: L.cols.costWith, font: 'helvetica' }; // Cost Price (centered like Selling Price)
    columnStyles[5] = { halign: 'center', cellWidth: L.cols.sellWith, font: 'helvetica' }; // Selling Price
    columnStyles[6] = { halign: 'center', cellWidth: L.cols.updWith, font: 'helvetica' }; // Price Updated
  } else {
    columnStyles[4] = { halign: 'center', cellWidth: L.cols.sellWithout, font: 'helvetica' }; // Selling Price
    columnStyles[5] = { halign: 'center', cellWidth: L.cols.updWithout, font: 'helvetica' }; // Price Updated
  }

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
      font: 'helvetica',
    },
    alternateRowStyles: {
      fillColor: white,
    },
    columnStyles,
    margin: { left: margin, right: margin },
    tableWidth: contentWidth,
    didParseCell: (hookData) => {
      if (hookData.section === 'head') {
        hookData.cell.styles.font = 'helvetica';
        hookData.cell.styles.halign = 'center';
      }
    },
  });

  // ─── Footer summary ───
  const { ensureRoom } = createPdfPaginator(doc, margin);
  y = ensureRoom(doc.lastAutoTable.finalY + 8, 5);
  setDefaultFont('bold');
  doc.setFontSize(L.body);
  doc.setTextColor(...darkGray);
  doc.text(`Total Products: ${products.length}`, margin, y);

  setDefaultFont('normal');
  doc.setFontSize(L.small);
  doc.setTextColor(...medGray);
  doc.text(`Generated on ${fmtDate(getLocalDateString())}`, rightValX, y, { align: 'right' });

  // ─── Return PDF data ───
  const pdfBase64 = doc.output('datauristring').split(',')[1];
  const fileName = `Price_List_${getLocalDateString()}`;

  return { pdfBase64, fileName, paper };
}
