/**
 * USD formatting for the product surface.
 *
 * The locale is pinned here and nowhere else. `toLocaleString()` without a
 * locale uses the machine's default, so a judge on `de-DE` would see
 * `$1.234,56` where the screenshot shows `$1,234.56`. Pinning it is the
 * difference between a verified number and a different number.
 *
 * Measured behaviour of `Intl.NumberFormat("en-US")` on this machine, which the
 * code below relies on and the tests pin:
 *
 *   - group separator is `,` (U+002C), decimal separator is `.` (U+002E)
 *   - the minus sign is ASCII `-` (U+002D), not a typographic minus
 *   - `format(-0)` yields `"-0.00"`, so negative zero must be normalized first
 *   - `notation: "compact"` yields `K`/`M`/`B` and separates the unit with
 *     U+00A0, not a space — so the compact form here is built from our own unit
 *     table rather than delegated to `Intl`
 */

/** The one place the display locale is decided. */
export const DISPLAY_LOCALE = "en-US";

/** Rendered when a figure has no value. Never `0`, which is a real number. */
export const MISSING_GLYPH = "\u2014";

export type MissingValue = { readonly isMissing: true; readonly reason: string };

/**
 * A missing figure, carrying why it is missing.
 *
 * This exists as an object rather than a `"—"` string because a component has to
 * be able to branch on absence without comparing display text. Returning a
 * string that happens to be an em dash would make "missing" indistinguishable
 * from a value whose text is an em dash, and it would break the rule that a
 * function claiming to return a formatted number never returns a placeholder.
 */
export function missing(reason: string): MissingValue {
  if (reason.trim() === "") {
    throw new RangeError("missing() needs a reason: a dash with no explanation is not honest.");
  }
  return { isMissing: true, reason };
}

/**
 * Renders a `MissingValue` as the dash. The reason is the component's job.
 *
 * The parameter is checked rather than ignored. Without the check this function
 * would be a constant dressed as a formatter, and a caller that passed a real
 * number through a widened type would get a dash where a figure belongs — the
 * exact substitution the missing-value type exists to prevent.
 */
export function formatMissing(value: MissingValue): string {
  if (value.isMissing !== true) {
    throw new RangeError(
      "formatMissing: expected a MissingValue. Rendering a real figure as a dash " +
        "would hide data, which is the opposite of the rule this type enforces.",
    );
  }
  return MISSING_GLYPH;
}

function assertFinite(value: number, where: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${where}: ${String(value)} is not a finite number.`);
  }
}

/**
 * `-0` is not a negative quantity, but `Intl` renders it as `-0.00`. Normalizing
 * here means no caller has to remember, and `formatUsdSigned` cannot emit `-`.
 */
function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

/** Exact digit count, e.g. `formatNumber(1234.56, 2)` -> `"1,234.56"`. */
export function formatNumber(value: number, digits: number): string {
  assertFinite(value, "formatNumber");
  return new Intl.NumberFormat(DISPLAY_LOCALE, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(normalizeZero(value));
}

/** At most `maxDigits` decimals, and no padding: `12.4` -> `"12.4"`, `1` -> `"1"`. */
export function formatNumberTrimmed(value: number, maxDigits: number): string {
  assertFinite(value, "formatNumberTrimmed");
  return new Intl.NumberFormat(DISPLAY_LOCALE, {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDigits,
  }).format(normalizeZero(value));
}

/**
 * `$1,234.56`. The sign goes before the symbol, so `-$180.00` rather than
 * `$-180.00`, which is how a reader expects to see a negative amount.
 */
export function formatUsd(value: number): string {
  assertFinite(value, "formatUsd");
  const safe = normalizeZero(value);
  const sign = safe < 0 ? "-" : "";
  return `${sign}$${formatNumber(Math.abs(safe), 2)}`;
}

/** Always signed, so a delta reads as a delta: `+$184.00`, `-$180.00`. */
export function formatUsdSigned(value: number): string {
  assertFinite(value, "formatUsdSigned");
  const safe = normalizeZero(value);
  const sign = safe < 0 ? "-" : "+";
  return `${sign}$${formatNumber(Math.abs(safe), 2)}`;
}

/** Whole dollars, for totals where cents are noise: `$280`. */
export function formatUsdWhole(value: number): string {
  assertFinite(value, "formatUsdWhole");
  const safe = normalizeZero(value);
  const sign = safe < 0 ? "-" : "";
  return `${sign}$${formatNumber(Math.abs(safe), 0)}`;
}

/**
 * Short form for chart axes only: `$412`, `$12.4 K`, `$1.2 M`, `$1.2 B`.
 *
 * The unit table is ours rather than `Intl`'s. `Intl` separates the unit with
 * U+00A0, which is invisible, survives copy-paste, and would make an exact
 * string test fail on a machine whose ICU data differs. A regular space is
 * stated once here instead — `$12.4 K`, not `$12.4K`, because a unit glued to a
 * number reads as a suffix of a variable name rather than as a quantity.
 *
 * This rounds to whole dollars below $1,000, which is right for a value axis
 * (`$412`, `$600`) and wrong for a *price* axis: on the methodology figure's
 * `$0.50–$2.00` domain it printed four ticks as `$1`, `$1`, `$2`, `$2`, and both
 * range bounds as `$1`. Two different prices wearing one label is the one thing
 * an axis must never do. Prices use `formatUsdPrice`.
 */
export function formatUsdCompact(value: number): string {
  assertFinite(value, "formatUsdCompact");
  const safe = normalizeZero(value);
  const sign = safe < 0 ? "-" : "";
  const magnitude = Math.abs(safe);

  if (magnitude < 1_000) return `${sign}$${formatNumberTrimmed(magnitude, 0)}`;

  const { mantissa, suffix } = compactParts(magnitude);
  return `${sign}$${formatNumberTrimmed(mantissa, 1)} ${suffix}`;
}

/**
 * The rounding boundary is 999.95, not 1000.
 *
 * A value just under a unit, such as 999,999, would otherwise render as
 * `$1,000 K` — a mantissa of 1000 with a suffix that no longer makes sense. One
 * decimal place rounds it to 1000.0, so the unit has to step up at the point
 * where rounding reaches four digits, not at the exact power of ten.
 */
function compactParts(magnitude: number): { readonly mantissa: number; readonly suffix: string } {
  if (magnitude < 999_950) return { mantissa: magnitude / 1_000, suffix: "K" };
  if (magnitude < 999_950_000) return { mantissa: magnitude / 1_000_000, suffix: "M" };
  return { mantissa: magnitude / 1_000_000_000, suffix: "B" };
}

/**
 * A dollar amount below one dollar, at the precision the amount itself needs.
 *
 * ## Why `formatUsdCompact` cannot be used below a dollar
 *
 * The compact form rounds to whole dollars under $1,000 — correct for a value axis, and wrong for
 * a figure that is the reading itself. Measured live: the Starknet / SOL pool on PumpSwap reports
 * `liquidityUsd` of `0.0005649615081`, which the compact form printed as `$0`. A positive reserve
 * rendered as zero is the one substitution this product forbids, and it happened on the page
 * whose top card is that figure.
 *
 * `formatUsd` would print `$0.00` for the same value: the cents are real, and the reading is
 * smaller than the smallest unit it prints. So below a cent the decimals follow the *significant
 * digits* of the amount — three of them — and trailing zeros are dropped. Between a cent and a
 * dollar the exact cents form is already a faithful reading, so it is used.
 *
 * ## Why significant digits rather than a fixed decimal count
 *
 * A fixed count has to be capped, and the cap is where a positive figure silently becomes `$0`
 * again: the first draft capped at twelve decimals, so `1e-15` printed as `$0`. Significant
 * digits are scale-free, so no magnitude is rounded away. Zero is handled before this branch
 * because it is the one value that may legitimately print as zero.
 */
export function formatUsdFine(value: number): string {
  assertFinite(value, "formatUsdFine");
  const safe = normalizeZero(value);
  const sign = safe < 0 ? "-" : "";
  const magnitude = Math.abs(safe);

  if (magnitude === 0) return `${sign}$0.00`;
  if (magnitude >= 0.01) return `${sign}$${formatNumber(magnitude, 2)}`;

  return `${sign}$${formatSignificant(magnitude, 3)}`;
}

/**
 * At most `digits` significant digits, no padding, no exponent: `0.0005649…` -> `"0.000565"`.
 *
 * `Intl`'s significant-digit mode never emits exponential notation in `decimal` style, so the
 * result is the plain figure every other formatter on this surface prints.
 */
function formatSignificant(value: number, digits: number): string {
  return new Intl.NumberFormat(DISPLAY_LOCALE, {
    minimumFractionDigits: 0,
    maximumSignificantDigits: digits,
  }).format(normalizeZero(value));
}

/**
 * A price, with enough decimals to keep two different prices distinguishable.
 *
 * A price axis cannot round to whole dollars: `$0.80` and `$1.25` would both print
 * as `$1`, and the reader comparing a bound rule against the axis would be reading
 * the wrong number. So the decimals are chosen from the magnitude — two above $1,
 * three below $0.1 — which is the same rule a price feed uses, and it is stated
 * here once rather than at each call site.
 *
 * `Intl` with `maximumFractionDigits` and no `minimumFractionDigits` would drop a
 * trailing zero, so `$1.10` would print as `$1.1` and the axis labels would have
 * ragged widths. The digits are fixed per magnitude instead.
 */
export function formatUsdPrice(value: number): string {
  assertFinite(value, "formatUsdPrice");
  const safe = normalizeZero(value);
  const sign = safe < 0 ? "-" : "";
  const magnitude = Math.abs(safe);
  const digits = magnitude < 0.1 ? 3 : 2;

  return `${sign}$${formatNumber(magnitude, digits)}`;
}
