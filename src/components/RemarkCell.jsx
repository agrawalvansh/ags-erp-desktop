// src/components/RemarkCell.jsx
// A remark shown under the main text of a table cell (invoice / payment type): it never grows the row. Up to about three lines are shown; a longer text scrolls inside
// its own small box (and that box can be reached with the keyboard, so the rest can be read without a mouse).
export default function RemarkCell({ text }) {
  if (!text) return null;
  const long = String(text).length > 60;
  return (
    <div
      className="mt-1 max-h-14 overflow-y-auto [scrollbar-width:thin] border-l-2 border-[#E2E8F0] pl-2 pr-1 text-xs font-normal leading-snug text-[#434655] [overflow-wrap:anywhere]"
      tabIndex={long ? 0 : undefined}
      role={long ? 'region' : undefined}
      aria-label={long ? 'Remark (scrollable)' : undefined}
    >
      {text}
    </div>
  );
}
