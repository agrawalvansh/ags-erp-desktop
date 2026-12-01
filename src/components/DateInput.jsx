// src/components/DateInput.jsx
// The app's ONE date field. It always shows and accepts dd/mm/yyyy (the native <input type="date"> follows the
// Windows regional format, so the same app showed 11/23/2026 on a US-format PC), validates real calendar dates, and
// keeps a calendar button for picking with the mouse.
//
// Drop-in for <input type="date">: `value` is the stored form "YYYY-MM-DD" and `onChange` receives an event-like
// object whose `target.value` is "YYYY-MM-DD" (or "" when the box is cleared) and whose `target.name` is the name prop.
// Typing: digits only, slashes are inserted ("23112026" -> "23/11/2026"); the value is reported as soon as the text is
// a real date. An unfinished / impossible date is flagged (red) and on leaving the box the last good date comes back.
import { useEffect, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { formatDMY, maskDMY, parseDMY } from '../utils/dateUtils';

// width classes of the caller (w-40, w-full, max-w-xs ...) belong to the wrapper; the input then fills it
const WIDTH_CLASS = /(^|\s)((?:min-|max-)?w-(?:full|auto|fit|min|max|screen|\d+(?:\.\d+)?|\d+\/\d+|\[[^\]]+\]))(?=\s|$)/g;

export default function DateInput({
  value, onChange, name, id, className = '', disabled = false, required = false,
  placeholder = 'dd/mm/yyyy', 'aria-label': ariaLabel, 'aria-describedby': describedBy, ...rest
}) {
  const [text, setText] = useState(formatDMY(value));
  const [invalid, setInvalid] = useState(false);
  const pickerRef = useRef(null);

  // the value can change from outside (loading a record, "New" button, the calendar): show it
  useEffect(() => { setText(formatDMY(value)); setInvalid(false); }, [value]);

  const widthClasses = [...className.matchAll(WIDTH_CLASS)].map((m) => m[2]).join(' ');
  const inputClasses = className.replace(WIDTH_CLASS, ' ').replace(/\s+/g, ' ').trim();

  const report = (iso) => onChange?.({ target: { name, id, value: iso }, currentTarget: { name, id, value: iso }, type: 'change', preventDefault() {}, stopPropagation() {} });

  const handleType = (e) => {
    const masked = maskDMY(e.target.value);
    setText(masked);
    if (masked === '') { setInvalid(false); report(''); return; }
    if (masked.length < 10) { setInvalid(false); return; }       // still typing
    const iso = parseDMY(masked);
    setInvalid(!iso);
    if (iso) report(iso);
  };

  const handleBlur = (e) => {
    if (text !== formatDMY(value)) { setText(formatDMY(value)); } // unfinished or impossible date: back to the last good one
    setInvalid(false);
    rest.onBlur?.(e);
  };

  const openCalendar = () => {
    const picker = pickerRef.current;
    if (!picker || disabled) return;
    try { picker.showPicker(); } catch { picker.focus(); }
  };

  return (
    <div className={`relative ${widthClasses}`.trim()}>
      <input
        {...rest}
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={10}
        value={text}
        onChange={handleType}
        onBlur={handleBlur}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        aria-label={ariaLabel || (id ? undefined : 'Date, day month year')}
        aria-describedby={describedBy}
        aria-invalid={invalid ? true : undefined}
        title={invalid ? 'Enter a real date as dd/mm/yyyy' : undefined}
        className={`${inputClasses} w-full pr-9 tabular-nums ${invalid ? 'ring-2 ring-[#BA1A1A]/40 focus:ring-[#BA1A1A]/50' : ''}`}
      />
      <button
        type="button"
        tabIndex={-1}
        onClick={openCalendar}
        disabled={disabled}
        aria-label="Open calendar"
        title="Open calendar"
        className="absolute inset-y-0 right-0 flex w-9 cursor-pointer items-center justify-center rounded-r-lg text-[#64748B] transition-colors hover:text-[#004AC6] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#004AC6]/40 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <CalendarDays size={16} aria-hidden="true" />
      </button>
      {/* the browser's own calendar popup, used only for picking; never shown or focused by itself */}
      <input
        ref={pickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        value={value || ''}
        onChange={(e) => report(e.target.value)}
        className="pointer-events-none absolute right-0 top-0 h-full w-9 opacity-0"
      />
    </div>
  );
}
