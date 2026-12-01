// src/utils/moneyTones.js
// The colour language for money, defined ONCE and used by every money summary (Calculation Summary, Payment History,
// balance boxes). Colour is never the only signal: every figure also has a label and a sign.
//   total    blue   the document total (Grand Total)
//   received green  money received (payments, "Paid in full")
//   due      red    money still to be paid (Pending, Balance due)
//   muted    grey   adjustments that are neither good nor bad (Round Off), captions
//   neutral  black  ordinary figures (Subtotal, charges)
// (Tailwind text-colour classes. Green #047857 and red #B91C1C have contrast of at least 5:1 on white.)
export const MONEY_TONES = {
  neutral: 'text-[#191C1E]',
  muted: 'text-[#64748B]',
  received: 'text-[#047857]',
  due: 'text-[#B91C1C]',
  total: 'text-[#004AC6]',
};
