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

/**
 * A multiplicative factor, as `1.48x`.
 *
 * ## Why this is not `formatPct`
 *
 * A ratio of two fees is not a percentage of anything. `1.48x` reads as "one and a
 * half times", and `148%` reads as a share of a whole — the second invites the
 * reader to ask "of what?", and there is no answer. The `x` suffix also makes the
 * factors of a product visibly multiply, which is the whole point of printing them
 * that way.
 *
 * ## Why the digits depend on the magnitude
 *
 * The factors span three orders of magnitude on the committed data: a share ratio
 * of `0.30` and a volume ratio of `4.08` sit in one sentence. Two decimals renders
 * `0.30x` and `4.08x`, both legible. A factor below `0.01` would round to `0.00x`,
 * which reads as "none", so small factors get an extra digit rather than a lie.
 */
export function formatRatio(factor: number): string {
  if (!Number.isFinite(factor)) {
    throw new RangeError(`formatRatio: ${String(factor)} is not a finite number.`);
  }
  if (factor <= 0) {
    throw new RangeError(
      `formatRatio: a factor must be positive, got ${String(factor)}. ` +
        "A ratio against zero is not a factor a reader can multiply.",
    );
  }

  const digits = factor < 0.01 ? 4 : 2;
  return `${formatNumber(factor, digits)}x`;
}
