// src/components/FieldError.jsx
// One look for every inline form-validation message (icon + text, red, announced to screen readers),
// and the matching input style so an invalid field is red even while it has focus.
import { AlertCircle } from 'lucide-react';

/** Inline message under a field. The icon never shrinks; long text wraps next to it, not under it. */
export default function FieldError({ id, children }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs font-medium leading-snug text-[#BA1A1A]">
      <AlertCircle size={13} className="mt-px shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/** Standard filled input used on the add-item forms (Orders, Invoice, Quick Sales); red ring (also on focus) when invalid.
 *  `extra` = additional padding classes, e.g. 'pr-8' when an icon sits inside the box. */
export const inputClass = (invalid, extra = '') =>
  `w-full bg-[#F2F4F6] border-none rounded-lg py-2.5 px-3 text-sm transition-all outline-none focus:bg-white focus:ring-2 ${
    invalid ? 'ring-2 ring-[#BA1A1A]/40 focus:ring-[#BA1A1A]/50' : 'focus:ring-[#004AC6]/15'
  } ${extra}`.trim();
