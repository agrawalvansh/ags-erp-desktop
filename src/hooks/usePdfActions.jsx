import { useState, useCallback, useRef } from 'react';
import { toast } from 'react-hot-toast';
import { listPrinters, sendToPrinter, saveAsPdf, printerTargetName } from '../utils/pdfActions';
import PdfSavedToast from '../components/PdfSavedToast';
import { DEFAULT_PAPER } from '../utils/paper';

const invoke = (...args) => window.api.invoke(...args);

/**
 * Print / Save-as-PDF for any page that builds a PDF (`{ pdfBase64, fileName }`).
 *
 *   const pdf = usePdfActions();
 *   pdf.openPdf((paper) => generateXxxPDF({ ...data, paper }));   // opens the print dialog; paper is 'A5' (default) or 'A4'
 *   <PrinterSelectionModal {...pdf.modalProps} title="Print …" subtitle={pdf.pending?.fileName} />
 *
 * The PAPER SIZE is chosen in the dialog (A5 by default, every time it opens; A4 when A4 paper is loaded). The page hands over a
 * function that builds the PDF for a given paper, and the dialog rebuilds it when the choice changes.
 *
 * Same behaviour and messages everywhere:
 *   Print    -> "Print job sent successfully to <printer>"  /  "Failed to print: <reason>"
 *   Save as  -> native Save dialog, then a "PDF saved" card (file name, folder, Show in folder)  /
 *               "Save cancelled — no file was saved" (dialog stays open)  /  "Failed to save PDF: <reason>"
 */
export default function usePdfActions() {
  const [pending, setPending] = useState(null);
  const [showPrinterModal, setShowPrinterModal] = useState(false);
  const [printerList, setPrinterList] = useState([]);
  const [defaultPrinter, setDefaultPrinter] = useState('');
  const [selectedPrinter, setSelectedPrinter] = useState('');
  const generateRef = useRef(null);   // (paper) => { pdfBase64, fileName, paper }
  const metaRef = useRef({});          // extra facts the page wants to keep next to the PDF (e.g. a product count)
  const printSubmittedRef = useRef(false);

  const closeModal = useCallback(() => {
    setShowPrinterModal(false);
    setPending(null);
    generateRef.current = null;
  }, []);

  /**
   * Build the PDF (A5) and show the dialog. `generate(paper)` must return { pdfBase64, fileName, paper }.
   * The first build is synchronous, so an error in it reaches the caller's own try / catch.
   */
  const openPdf = useCallback((generate, meta = {}) => {
    printSubmittedRef.current = false;
    generateRef.current = generate;
    metaRef.current = meta;
    const first = generate(DEFAULT_PAPER);
    setPending({ ...first, ...meta });
    return (async () => {
      const found = await listPrinters(invoke);
      setPrinterList(found.printers);
      setDefaultPrinter(found.defaultPrinter);
      setSelectedPrinter('');
      setShowPrinterModal(true);
    })();
  }, []);

  /** The user switched the paper in the dialog: rebuild the PDF for it. */
  const changePaper = useCallback((paper) => {
    if (!generateRef.current) return;
    try {
      setPending({ ...generateRef.current(paper), ...metaRef.current });
    } catch (err) {
      toast.error(`Could not prepare the ${paper} PDF: ${err?.message || 'unknown error'}`);
    }
  }, []);

  const confirmPrint = async () => {
    if (!pending || printSubmittedRef.current) return;
    printSubmittedRef.current = true;
    const job = {
      pdfBase64: pending.pdfBase64,
      printerName: selectedPrinter,
      defaultPrinter,
      fileName: pending.fileName,
    };
    // Close the dialog immediately so the UI is never blocked while PDFtoPrinter.exe runs;
    // update the loading toast once the main process confirms success or failure.
    closeModal();
    const target = printerTargetName({ printerName: job.printerName, defaultPrinter: job.defaultPrinter });
    const toastId = toast.loading(`Printing to ${target}...`);
    const result = await sendToPrinter(invoke, job);
    if (result.ok) toast.success(result.message, { id: toastId });
    else toast.error(result.message, { id: toastId });
  };

  const savePdf = async () => {
    if (!pending) return;
    const result = await saveAsPdf(invoke, { pdfBase64: pending.pdfBase64, fileName: pending.fileName });
    if (result.status === 'saved') {
      closeModal();
      // File name, folder, "Show in folder" and a close button (see PdfSavedToast)
      toast.custom((t) => <PdfSavedToast t={t} filePath={result.filePath} />, { duration: 10000 });
    } else if (result.status === 'canceled') {
      toast(result.message); // dialog stays open so the user can pick Print or try again
    } else {
      toast.error(result.message);
    }
  };

  return {
    pending,
    openPdf,
    closeModal,
    /** spread into <PrinterSelectionModal /> together with its title and subtitle */
    modalProps: {
      isOpen: showPrinterModal,
      onClose: closeModal,
      printers: printerList,
      defaultPrinter,
      selectedPrinter,
      onSelectPrinter: setSelectedPrinter,
      onPrint: confirmPrint,
      onDownload: savePdf,
      isPrinting: false,
      paper: pending?.paper || DEFAULT_PAPER,
      onPaperChange: changePaper,
    },
  };
}
