import { Printer, Save } from 'lucide-react'

/**
 * Shared printer selection modal.
 * Extracts the identical modal currently duplicated in Invoice, CreateQuickSales,
 * AddCustomerOrder, and AddSupplierOrder.
 *
 * @param {boolean}  isOpen           - Controls visibility
 * @param {Function} onClose          - Called on close/cancel
 * @param {Array}    printers         - List of available printer name strings
 * @param {string}   defaultPrinter   - Name of the system default printer (optional; shown on the first option)
 * @param {string}   selectedPrinter  - Currently selected printer name
 * @param {Function} onSelectPrinter  - Called with printer name when selected
 * @param {Function} onPrint          - Called when Print button clicked
 * @param {Function} onDownload       - Called when the Save as PDF button is clicked (optional)
 * @param {string}   paper            - 'A5' | 'A4' (the PDF is built for this paper)
 * @param {Function} onPaperChange    - Called with 'A5' / 'A4' when the user switches paper (optional; hides the selector when missing)
 * @param {boolean}  isPrinting       - Loading state for print button
 * @param {string}   title            - Title text (e.g. "Print Invoice")
 * @param {string}   subtitle         - Subtitle / filename text
 */
export default function PrinterSelectionModal({
  isOpen,
  onClose,
  printers = [],
  defaultPrinter = '',
  selectedPrinter,
  onSelectPrinter,
  onPrint,
  onDownload,
  isPrinting = false,
  paper = 'A5',
  onPaperChange,
  title = 'Print',
  subtitle = '',
}) {
  if (!isOpen) return null

  return (
    <div role="presentation" className="fixed inset-0 flex items-center justify-center z-[100] print:hidden" style={{ background: 'rgba(255, 255, 255, 0.7)', backdropFilter: 'blur(8px)' }}>
      <div role="dialog" aria-modal="true" aria-labelledby="dialog-title-1" tabIndex={-1} className="bg-white rounded-xl shadow-2xl p-6 max-w-md mx-4 w-full outline-none">
        <div className="flex items-center justify-center mb-4">
          <div className="w-12 h-12 bg-blue-50 rounded-full flex items-center justify-center">
            <Printer className="text-[#2563EB]" size={24} />
          </div>
        </div>
        <h2 id="dialog-title-1" className="text-xl font-bold text-[#0F172A] text-center mb-2">
          {title}
        </h2>
        {subtitle && (
          <p className="text-[#64748B] text-center mb-4 text-sm">
            {subtitle}
          </p>
        )}

        {/* Paper size: the PDF is built for the paper that is loaded in the printer (A5 is the default) */}
        {onPaperChange && (
          <fieldset className="mb-5">
            <legend className="mb-2 text-xs font-semibold uppercase text-[#434655]">Paper size</legend>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#F2F4F6] p-1">
              {['A5', 'A4'].map((size) => (
                <label
                  key={size}
                  className={`flex cursor-pointer items-center justify-center rounded-md px-3 py-2 text-sm font-semibold transition-colors focus-within:ring-2 focus-within:ring-[#2563EB]/40 ${
                    paper === size ? 'bg-white text-[#004AC6] shadow-sm' : 'text-[#434655] hover:text-[#191C1E]'
                  }`}
                >
                  <input
                    type="radio"
                    name="print-paper-size"
                    value={size}
                    checked={paper === size}
                    onChange={() => onPaperChange(size)}
                    className="sr-only"
                  />
                  {size}
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-[#64748B]">Choose the size of the paper loaded in the printer.</p>
          </fieldset>
        )}

        {/* Printer Selection */}
        <div className="mb-6">
          <label htmlFor="printersel-select-printer" className="block text-xs font-semibold text-[#434655] uppercase mb-2">Select Printer</label>
          <select id="printersel-select-printer"
            value={selectedPrinter}
            onChange={(e) => onSelectPrinter(e.target.value)}
            className="w-full py-3 px-4 bg-[#F2F4F6] border border-[#E2E8F0] rounded-lg text-sm font-medium appearance-none cursor-pointer focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
          >
            <option value="">{defaultPrinter ? `Default Printer (${defaultPrinter})` : 'Default Printer'}</option>
            {printers.map((printer, idx) => (
              <option key={idx} value={printer}>{printer}</option>
            ))}
          </select>
          {printers.length === 0 && (
            <p className="text-xs text-[#64748B] mt-1">Using system default printer</p>
          )}
        </div>

        {/* Actions */}
        <div className="flex gap-3">
          <button
            onClick={onPrint}
            disabled={isPrinting}
            className={`flex-1 px-4 py-2.5 rounded-lg bg-[#2563EB] text-white font-medium hover:bg-[#1D4ED8] transition-colors cursor-pointer flex items-center justify-center gap-2 ${isPrinting ? 'opacity-50' : ''}`}
          >
            <Printer size={16} />
            {isPrinting ? 'Printing...' : 'Print'}
          </button>
          {onDownload && (
            <button
              onClick={onDownload}
              className="flex-1 px-4 py-2.5 rounded-lg border border-[#E2E8F0] text-[#434655] font-medium hover:bg-[#F1F5F9] transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <Save size={16} />
              Save as PDF
            </button>
          )}
        </div>

        {/* Cancel */}
        <button
          onClick={onClose}
          className="w-full mt-3 py-2 text-sm text-[#64748B] hover:text-[#0F172A] transition-colors cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
