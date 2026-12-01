// src/components/PdfSavedToast.jsx
// "PDF saved" confirmation shown after Save as PDF (every printable page). Rendered through
// toast.custom(...) by usePdfActions.
//   - file name first (what the user is looking for), folder underneath in a quieter colour
//   - "Show in folder" opens Explorer with the file selected
//   - a close button; stays up long enough to read and pauses while the pointer is over it
//   - screen readers announce it (polite live region); keyboard reachable with a visible focus ring
import { CheckCircle2, FolderOpen, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { splitFilePath, showInFolder } from '../utils/pdfActions';

export default function PdfSavedToast({ t, filePath }) {
  const { name, folder } = splitFilePath(filePath);

  const openFolder = async () => {
    const res = await showInFolder((...a) => window.api.invoke(...a), filePath);
    if (!res.ok) toast.error(res.message);
  };

  return (
    <div
      {...t.ariaProps}
      className={`pointer-events-auto flex w-[min(520px,92vw)] items-start gap-3 rounded-xl bg-[#0F172A] py-3.5 pl-4 pr-3 text-white shadow-xl ring-1 ring-white/10 transition duration-200 motion-reduce:transition-none ${
        t.visible ? 'translate-y-0 opacity-100' : '-translate-y-2 opacity-0'
      }`}
    >
      <CheckCircle2 size={22} className="mt-0.5 shrink-0 text-[#4ADE80]" aria-hidden="true" />

      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold leading-snug">PDF saved</p>
        <p className="mt-0.5 break-words text-[13px] font-medium leading-snug text-slate-100" title={filePath}>{name}</p>
        {folder && (
          <p className="mt-0.5 break-words text-xs leading-snug text-slate-400">in {folder}</p>
        )}
        <button
          type="button"
          onClick={openFolder}
          className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
        >
          <FolderOpen size={14} aria-hidden="true" />
          Show in folder
        </button>
      </div>

      <button
        type="button"
        onClick={() => toast.dismiss(t.id)}
        aria-label="Dismiss"
        className="-mr-0.5 -mt-0.5 shrink-0 cursor-pointer rounded-md p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
