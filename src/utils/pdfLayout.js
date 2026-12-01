// src/utils/pdfLayout.js
// Shared pagination and text-wrapping helpers for jsPDF generators so headers never overlap
// on narrow A5 sheets and bottom note / totals blocks never split awkwardly across blank pages.

/** Draw text wrapped within maxWidth and return the new Y coordinate. */
export function drawWrappedText(doc, text, x, y, maxWidth, lineHeight) {
  const lines = doc.splitTextToSize(String(text || ''), Math.max(10, maxWidth));
  let curY = y;
  for (const line of lines) {
    doc.text(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

/** Trim text with "..." using measured font width so it fits inside maxWidth. */
export function clipToWidth(doc, text, maxWidth) {
  const s = String(text || '');
  if (doc.getTextWidth(s) <= maxWidth) return s;
  let end = s.length;
  while (end > 1 && doc.getTextWidth(`${s.slice(0, end).trimEnd()}...`) > maxWidth) {
    end -= 1;
  }
  return `${s.slice(0, end).trimEnd()}...`;
}

/**
 * Create a page-aware Y cursor helper for side-by-side / stacked PDF footer blocks.
 * If the whole block fits on a single page (`blockHeight <= usableHeight`) but not in the
 * remaining space below `y`, `moveWholeBlockIfNeeded` advances ONCE before anything is drawn.
 * If a column still overflows onto subsequent pages, `ensureRoom` reuses an existing page
 * (created by the sibling column) before calling `doc.addPage()`.
 */
export function createPdfPaginator(doc, margin) {
  const pageHeight = doc.internal.pageSize.getHeight();
  const bottomLimit = pageHeight - margin;
  const topY = margin + 4;
  const usableHeight = bottomLimit - topY;

  const moveWholeBlockIfNeeded = (y, blockHeight) => {
    if (y + blockHeight > bottomLimit && blockHeight <= usableHeight) {
      doc.addPage();
      return topY;
    }
    return y;
  };

  const ensureRoom = (yNow, need, pageState) => {
    if (yNow + need <= bottomLimit) return yNow;
    if (pageState) {
      pageState.page += 1;
      if (pageState.page <= doc.getNumberOfPages()) {
        doc.setPage(pageState.page);
      } else {
        doc.addPage();
      }
    } else {
      doc.addPage();
    }
    return topY;
  };

  return { bottomLimit, topY, usableHeight, moveWholeBlockIfNeeded, ensureRoom };
}
