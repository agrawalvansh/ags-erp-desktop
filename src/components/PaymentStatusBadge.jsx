// src/components/PaymentStatusBadge.jsx
// One status chip for an invoice's payment state, used in the invoice header and in the Payment History card.
// Same colours as before; the dot gives a second signal besides colour.
const STATUS = {
  awaiting_payment: { label: 'Awaiting Payment', chip: 'bg-blue-100 text-blue-700', dot: 'bg-blue-500' },
  partially_paid: { label: 'Partially Paid', chip: 'bg-amber-100 text-amber-800', dot: 'bg-amber-500' },
  paid: { label: 'Paid', chip: 'bg-emerald-100 text-emerald-700', dot: 'bg-emerald-500' },
  overdue: { label: 'Overdue', chip: 'bg-red-100 text-[#B91C1C]', dot: 'bg-red-500' },
};

export default function PaymentStatusBadge({ status, className = '' }) {
  if (!status) return null;
  const s = STATUS[status] || STATUS.overdue; // unknown values keep the old behaviour (shown as Overdue)
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${s.chip} ${className}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} aria-hidden="true" />
      {s.label}
    </span>
  );
}
