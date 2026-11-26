/**
 * Coerces an unknown/numeric input into a finite non-negative number (`>= 0`).
 */
export function clampNonNegative(value: unknown, fallback = 0): number {
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    typeof value === "boolean"
  ) {
    return fallback;
  }
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

/**
 * Clamps a numeric value inclusively within `[min, max]`.
 */
export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Rounds any finite number to the specified decimal precision.
 */
export function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round((Number.isFinite(value) ? value : 0) * factor) / factor;
}

/**
 * Clamps a number to `>= 0` before rounding to `decimals`.
 */
export function roundNonNegative(value: number, decimals = 2): number {
  return roundTo(clampNonNegative(value), decimals);
}

/**
 * Truncates a non-negative number toward zero at the given decimal places
 * (required by US EPA 40 CFR Part 58 Appendix G breakpoint truncation rules).
 */
export function truncateToDecimal(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.floor(Number((clampNonNegative(value) * factor).toFixed(6))) / factor;
}

/**
 * Rounds a non-negative number to the nearest integer.
 */
export function roundToInteger(value: number): number {
  return Math.round(clampNonNegative(value));
}
