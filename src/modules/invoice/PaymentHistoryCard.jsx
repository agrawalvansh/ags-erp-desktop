// src/modules/invoice/PaymentHistoryCard.jsx
// The Payment History card of a saved invoice: status, Grand total / Paid / Balance at a glance, the list of payments
// (date, type, amount, remark) with edit / delete, and a "Total paid" footer. The add / edit form is passed in as
// `children` and shown under the list.
//
// Type scale used here (Inter): labels 11px semibold uppercase grey · body 14px regular · figures semibold (tabular) ·
// nothing heavier than bold. Colours come from MONEY_TONES (green = received, red = due).
import { SquarePen, Trash2, Plus } from 'lucide-react';
import PaymentStatusBadge from '../../components/PaymentStatusBadge';
import { MONEY_TONES } from '../../utils/moneyTones';
import { formatWhole } from '../../utils/formatMoney';
import { formatDMY } from '../../utils/dateUtils';

const TH = 'py-3 text-[11px] font-semibold uppercase tracking-wide text-[#64748B]';

function Stat({ label, tone, children }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">{label}</p>
      <p className={`mt-1 truncate text-lg font-semibold tabular-nums ${MONEY_TONES[tone]}`}>{children}</p>
    </div>
  );
}

export default function PaymentHistoryCard({
  payments, grandTotal, totalPaid, balanceDue, status, canAdd, onAdd, onEdit, onDelete, children,
}) {
  const total = Number(grandTotal) || 0;
  const paid = Number(totalPaid) || 0;
  const due = Number(balanceDue) || 0;

  return (
    <section aria-label="Payment history" className="overflow-hidden rounded-xl border border-[#C3C6D7]/10 bg-white shadow-sm print:hidden">
      {/* Title + status + Add */}
      <div className="flex items-center justify-between gap-4 border-b border-[#ECEEF0] px-6 py-4">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="text-[15px] font-semibold text-[#191C1E]">Payment History</h3>
          <PaymentStatusBadge status={status} />
        </div>
        {canAdd && (
          <button
            type="button"
            onClick={onAdd}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-[#004AC6]/20 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#004AC6]/40 focus-visible:ring-offset-2 active:scale-95"
            style={{ background: 'linear-gradient(135deg, #004AC6 0%, #2563EB 100%)' }}
          >
            <Plus size={14} aria-hidden="true" />
            Add Payment
          </button>
        )}
      </div>

      {/* Grand total / Paid / Balance at a glance */}
      <div className="grid grid-cols-3 gap-4 border-b border-[#ECEEF0] bg-[#F8FAFC] px-6 py-4">
        <Stat label="Grand total" tone="neutral">₹{formatWhole(total)}</Stat>
        <Stat label="Paid" tone="received">₹{formatWhole(paid)}</Stat>
        <Stat label={due > 0 ? 'Balance due' : 'Balance'} tone={due > 0 ? 'due' : 'received'}>₹{formatWhole(due > 0 ? due : 0)}</Stat>
      </div>

      {/* Payments */}
      {payments.length === 0 ? (
        <div className="px-6 py-8 text-center">
          <p className="text-sm font-medium text-[#434655]">No payments recorded yet</p>
          {canAdd && <p className="mt-1 text-xs text-[#64748B]">Use “Add Payment” when money is received.</p>}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-[#F2F4F6]">
                <th scope="col" className={`${TH} px-6 text-left`}>Date</th>
                <th scope="col" className={`${TH} px-3 text-left`}>Type</th>
                <th scope="col" className={`${TH} px-3 text-right`}>Amount</th>
                <th scope="col" className={`${TH} px-3 text-left`}>Remark</th>
                <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF0]">
              {payments.map((pay) => (
                <tr key={pay.id} className="transition-colors hover:bg-[#F8FAFC]">
                  <td className="whitespace-nowrap px-6 py-3 text-sm tabular-nums text-[#434655]">{formatDMY(pay.payment_date)}</td>
                  <td className="px-3 py-3">
                    <span className="inline-block whitespace-nowrap rounded-md bg-[#EFF6FF] px-2 py-0.5 text-xs font-medium text-[#1D4ED8]">{pay.payment_type}</span>
                  </td>
                  <td className={`whitespace-nowrap px-3 py-3 text-right text-sm font-semibold tabular-nums ${MONEY_TONES.received}`}>₹{formatWhole(pay.payment_amount)}</td>
                  <td className="max-w-[9.5rem] px-3 py-3 text-sm text-[#64748B]">
                    <span className="block truncate" title={pay.remark || ''}>{pay.remark || '—'}</span>
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex items-center justify-end gap-0.5">
                      <button
                        type="button"
                        onClick={() => onEdit(pay)}
                        aria-label={`Edit payment of ₹${formatWhole(pay.payment_amount)} on ${formatDMY(pay.payment_date)}`}
                        title="Edit payment"
                        className="cursor-pointer rounded-full p-2 text-[#434655] transition-all hover:bg-white hover:text-[#004AC6] hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#004AC6]/40"
                      >
                        <SquarePen size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(pay.id)}
                        aria-label={`Delete payment of ₹${formatWhole(pay.payment_amount)} on ${formatDMY(pay.payment_date)}`}
                        title="Delete payment"
                        className="cursor-pointer rounded-full p-2 text-[#434655] transition-all hover:bg-white hover:text-[#DC2626] hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]/40"
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-[#E2E8F0] bg-[#F8FAFC]">
                <td colSpan={2} className="whitespace-nowrap px-6 py-3 text-sm font-semibold text-[#191C1E]">
                  Total paid
                  <span className="ml-2 text-xs font-normal text-[#64748B]">{payments.length} {payments.length === 1 ? 'payment' : 'payments'}</span>
                </td>
                <td className={`whitespace-nowrap px-3 py-3 text-right text-sm font-semibold tabular-nums ${MONEY_TONES.received}`}>₹{formatWhole(paid)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Add / edit form (provided by the page) */}
      {children}
    </section>
  );
}
