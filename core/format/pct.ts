/**
 * Percentages, with the fraction-versus-points confusion made impossible.
 *
 * The most common bug in a product like this is printing `0.0572` as `"0.0572%"`
 * or `5.72` as `"572.00%"`. Both come from one function accepting either
 * convention. There are two functions here instead, and the name at the call
 * site states which one the caller meant.
 *
 *   formatPct(-0.0572)     -> "-5.72%"   (input is a fraction of 1)
 *   formatPctPoints(10)    -> "10.00%"   (input is already percentage points)
 */
import { DISPLAY_LOCALE, formatNumber } from "./usd.js";

const DEFAULT_DIGITS = 2;

/**
 * Treats `fraction` as a proportion of 1, so `0.0572` becomes `5.72%`.
 *
 * `Intl`'s percent style does the multiplication and the locale-aware rendering
 * in one step. Doing the `* 100` by hand would reintroduce the rounding error
 * the style exists to avoid — `0.0572 * 100` is `5.719999999999999`.
 */
export function formatPct(fraction: number, digits: number = DEFAULT_DIGITS): string {
  if (!Number.isFinite(fraction)) {
    throw new RangeError(`formatPct: ${String(fraction)} is not a finite number.`);
  }

  const safe = Object.is(fraction, -0) ? 0 : fraction;
  return new Intl.NumberFormat(DISPLAY_LOCALE, {
    style: "percent",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(safe);
}

/**
 * Treats `value` as percentage points already, so `10` becomes `10.00%`.
 *
 * No multiplication happens here. A caller holding `0.1` and meaning 0.1% must
 * use this function; a caller holding `0.1` and meaning 10% must use
 * `formatPct`.
 */
export function formatPctPoints(value: number, digits: number = DEFAULT_DIGITS): string {
  if (!Number.isFinite(value)) {
    throw new RangeError(`formatPctPoints: ${String(value)} is not a finite number.`);
  }

  const safe = Object.is(value, -0) ? 0 : value;
  return `${formatNumber(safe, digits)}%`;
}
