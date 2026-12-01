// src/components/OutputPreferences.jsx
// "Output Preferences" card shared by Invoice and Quick Sale: what the printed PDF looks like.
// Each option is its own row (own icon, label, optional caption, checkbox on the right) and the whole row is the
// click target. (The paper size is chosen in the print dialog, not here.)
import { Languages } from 'lucide-react';

function OptionRow({ icon: Icon, title, hint, checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 px-5 py-4 transition-colors hover:bg-[#F8FAFC] focus-within:bg-[#F8FAFC]">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#004AC6]" aria-hidden="true">
        <Icon size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-[#191C1E]">{title}</span>
        {hint && <span className="mt-0.5 block text-xs text-[#64748B]">{hint}</span>}
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-5 w-5 shrink-0 cursor-pointer rounded border-[#C3C6D7] text-[#004AC6] focus:ring-[#004AC6]/20"
      />
    </label>
  );
}

export default function OutputPreferences({ printMarathi, onPrintMarathi }) {
  return (
    <section aria-labelledby="output-prefs-title" className="print:hidden">
      <h3 id="output-prefs-title" className="mb-2 ml-1 block text-xs font-semibold uppercase tracking-wide text-[#434655]">Output Preferences</h3>
      <div className="divide-y divide-[#ECEEF0] overflow-hidden rounded-xl border border-[#C3C6D7]/10 bg-white shadow-sm">
        <OptionRow icon={Languages} title="Print Product Names in Marathi" checked={printMarathi} onChange={onPrintMarathi} />
      </div>
    </section>
  );
}
