/**
 * Returns today's date in YYYY-MM-DD format using local timezone.
 * 
 * IMPORTANT: Do NOT use `new Date().toISOString().split('T')[0]` for dates —
 * that uses UTC, which gives the wrong date between midnight and 5:30 AM IST.
 * Always use this function instead.
 */
export function getLocalDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const pad2 = (n) => String(n).padStart(2, '0');

/**
 * THE date format of the whole app, on screens and in PDFs: 23/11/2026 (dd/mm/yyyy).
 * - "2026-11-23" (a stored date)      -> read digit by digit, so no time-zone can move the day
 * - "23/11/2026" (already formatted)  -> unchanged
 * - a date-time (ISO or SQLite)       -> the LOCAL calendar date
 * - empty / unreadable                -> '' / the text as it came
 */
export function formatDMY(value) {
  if (value == null || value === '') return '';
  const text = String(value).trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (dateOnly) return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(text)) return text;
  const d = new Date(text);
  if (Number.isNaN(d.getTime())) return text;
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** 23/11/2026, 10:45 am — the date as above plus the local time (for timestamps such as "price updated"). */
export function formatDMYTime(value) {
  const d = new Date(value);
  if (value == null || value === '' || Number.isNaN(d.getTime())) return '';
  return `${formatDMY(value)}, ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}`;
}

/** Typing help for a dd/mm/yyyy box: keeps digits only (max 8) and inserts the slashes: "23112026" -> "23/11/2026". */
export function maskDMY(input) {
  const digits = String(input || '').replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** "23/11/2026" -> "2026-11-23" (the stored form); null unless it is a real calendar date (no 31/02, leap years respected). */
export function parseDMY(text) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(text || '').trim());
  if (!m) return null;
  const day = Number(m[1]), month = Number(m[2]), year = Number(m[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1) return null;
  const daysInMonth = new Date(year, month, 0).getDate();
  if (day > daysInMonth) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}
