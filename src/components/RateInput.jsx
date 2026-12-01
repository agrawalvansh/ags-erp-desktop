// src/components/RateInput.jsx
// The one input used for every RATE / PRICE box (product cost / selling price, the rate on an invoice, quick-sale or
// order line) — CHG-027. A rate may carry up to 2 decimals (4.5, 12.25): digits and one decimal point are accepted,
// a third decimal, a minus sign, "e", commas and letters cannot be typed, and a pasted "-5" or "4.555" is ignored.
// Amounts owed / paid (payments, ledger entries, charges, advances) use WholeNumberInput; quantity has its own box.
//
// It is a text box with a decimal keypad hint (type="number" reports "" while a value like "4." is being typed, which
// makes controlled inputs jump), so the value is always the text the user sees.
import { isAllowedRateText } from '../utils/rateInput';

export default function RateInput({ value, onChange, className = '', placeholder = '0', ...rest }) {
  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      placeholder={placeholder}
      value={value}
      onChange={(e) => { if (isAllowedRateText(e.target.value)) onChange(e); }}
      className={className}
    />
  );
}
