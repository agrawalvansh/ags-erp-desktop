// src/components/CalculationSummary.jsx
// The "Calculation Summary" card shared by Invoice and Quick Sale, so both look and behave the same.
//
// Colour language: see src/utils/moneyTones.js (blue total · green received · red due · grey adjustments).
// Type scale: labels regular / semibold, figures medium / semibold / bold (never heavier). Numbers use tabular
// figures so the right-hand column lines up digit under digit.
import { CheckCircle2 } from 'lucide-react';
import { MONEY_TONES as TONES } from '../utils/moneyTones';

/** The card with its title; rows go inside. */
export default function CalculationSummary({ children }) {
  return (
    <div className="rounded-2xl border border-[#C3C6D7]/10 bg-white p-6 shadow-[0_20px_50px_rgba(25,28,30,0.04)] sm:p-8">
      <h3 className="mb-6 border-b border-[#ECEEF0] pb-4 text-xs font-semibold uppercase tracking-wider text-[#434655]">
        Calculation Summary
      </h3>
      <div className="space-y-4">{children}</div>
    </div>
  );
}

/** One "label ........ figure" line. `hint` is a small grey line under the label. */
export function SummaryRow({ label, hint, tone = 'neutral', strong = false, children }) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      <div className="min-w-0">
        <span className="text-[#434655]">{label}</span>
        {hint && <span className="block text-xs text-[#94A3B8]">{hint}</span>}
      </div>
      <span className={`shrink-0 tabular-nums ${strong ? 'font-semibold' : 'font-medium'} ${TONES[tone] || TONES.neutral}`}>{children}</span>
    </div>
  );
}

/** The big blue total, separated from the rows above by a rule. */
export function GrandTotalRow({ children }) {
  return (
    <div className="mt-2 border-t border-[#ECEEF0] pt-6">
      <div className="flex items-center justify-between gap-4">
        <span className="text-sm font-semibold uppercase tracking-wide text-[#191C1E]">Grand Total</span>
        <span className="text-2xl font-bold tabular-nums text-[#004AC6]">{children}</span>
      </div>
    </div>
  );
}

/** The bottom line: red box with the amount still due, or a green "Paid in full" box. `amount` is already formatted. */
export function BalanceCallout({ due, amount }) {
  if (due > 0) {
    return (
      <div className="flex items-center justify-between gap-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3" role="status">
        <span className="text-sm font-semibold uppercase tracking-wide text-[#7F1D1D]">Pending</span>
        <span className="text-xl font-bold tabular-nums text-[#B91C1C]">₹{amount}</span>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3" role="status">
      <span className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-[#065F46]">
        <CheckCircle2 size={18} aria-hidden="true" />
        Paid in full
      </span>
      <span className="text-sm font-semibold tabular-nums text-[#047857]">₹0 due</span>
    </div>
  );
}
