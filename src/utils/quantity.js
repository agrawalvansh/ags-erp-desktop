// src/utils/quantity.js
// Quantities (kg, litres, pieces) keep UP TO 3 decimals; they are not money.
// Never use toFixed(2) on a quantity: it silently turns 0.125 into 0.13.

/** "0.125" -> "0.125", 2 -> "2", "1.5000" -> "1.5", "abc" -> "0". Exact to 3 decimals. */
export const normalizeQty = (value) => {
  const n = Math.round((parseFloat(value) || 0) * 1000) / 1000;
  return String(n);
};
