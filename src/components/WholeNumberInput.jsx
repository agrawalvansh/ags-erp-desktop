// src/components/WholeNumberInput.jsx
// The one input used for every MONEY field (rates, prices, payments, ledger amounts, charges).
// Whole rupees only: `- + e . ,` cannot be typed, negative paste is ignored, arrows stop at 0.
// (A pasted decimal like 10.5 is accepted as pasted — the backend/migration keep totals consistent.)
// Quantity boxes must NOT use this component (quantities keep up to 3 decimals).

const BLOCKED_KEYS = ['-', '+', 'e', 'E', '.', ','];

export default function WholeNumberInput({ value, onChange, onKeyDown, className = '', placeholder = '0', ...rest }) {
  return (
    <input
      {...rest}
      type="number"
      min="0"
      step="1"
      inputMode="numeric"
      placeholder={placeholder}
      value={value}
      onKeyDown={(e) => {
        if (BLOCKED_KEYS.includes(e.key)) e.preventDefault();
        onKeyDown?.(e);
      }}
      onChange={(e) => {
        const v = e.target.value;
        if (v === '' || Number(v) >= 0) onChange(e);
      }}
      className={className}
    />
  );
}
