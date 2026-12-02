/**
 * The one way a number becomes text inside a hash.
 *
 * `String(1e-7)` is `"1e-7"` and `String(1e21)` is `"1e+21"`. Both are legal
 * JSON-ish text, both are exponent notation, and neither is what a reader
 * expects to see when they verify a hash by hand. More importantly, exponent
 * notation is a formatting decision made by the engine, not by us, and a
 * formatting decision we do not control is a way for two machines to disagree.
 *
 * So: plain decimal notation, always. No exponent, no trailing zeros, `.` as
 * the separator.
 *
 * The digits come from `String(value)`, which is the shortest text that
 * round-trips to the same double. That is the right source: it is the only
 * representation that is guaranteed to parse back to the exact same bit
 * pattern, so the canonical form never loses or invents precision. We only
 * rewrite *notation*, never the value.
 */

/**
 * `-0` is normalized to `"0"`.
 *
 * The alternative was to reject it, and rejection is the wrong call here. A
 * computation can legitimately land on negative zero — `-1 * 0`, or any
 * expression whose sign is derived from a difference that happens to be zero —
 * and the result would then be unhashable for a reason that has nothing to do
 * with the maths. `-0` and `0` are the same number, so they get the same text.
 *
 * Note this differs from `ClampError`, which reports `-0` distinctly. That is
 * not an inconsistency: an error message describes what the caller passed,
 * while a hash describes what the value *is*. Only one of those should be
 * sign-sensitive.
 */

const EXPONENTIAL_MARKER = /[eE]/;

/**
 * Formats a finite number for canonical serialization.
 *
 * Throws `RangeError` on `NaN`, `Infinity` and `-Infinity`. None of them has a
 * JSON representation, and `JSON.stringify` silently turns all three into
 * `null` — which would make a failed computation hash identically to a
 * genuinely null field.
 */
export function formatCanonicalNumber(value: number): string {
  if (!Number.isFinite(value)) {
    throw new RangeError(
      `canonicalize: ${String(value)} is not a finite number. ` +
        "A non-finite value has no deterministic text form and cannot be hashed.",
    );
  }

  if (Object.is(value, -0)) return "0";

  const text = String(value);
  if (!EXPONENTIAL_MARKER.test(text)) return text;

  return trimTrailingZeros(expandExponential(text));
}

/**
 * Rewrites `"1.5e-8"` as `"0.000000015"`.
 *
 * Only called when the text actually contains an exponent marker; `String()`
 * emits that form only outside `[1e-6, 1e21)`, so this is the whole of the
 * problem rather than a sample of it.
 */
function expandExponential(text: string): string {
  const markerIndex = text.search(EXPONENTIAL_MARKER);
  const mantissa = text.slice(0, markerIndex);
  const exponent = Number.parseInt(text.slice(markerIndex + 1), 10);

  const isNegative = mantissa.startsWith("-");
  const unsigned = isNegative ? mantissa.slice(1) : mantissa;

  const dotIndex = unsigned.indexOf(".");
  const digits = unsigned.replace(".", "");
  const integerLength = dotIndex === -1 ? unsigned.length : dotIndex;

  const plain = placeDecimalPoint(digits, integerLength + exponent);
  return isNegative ? `-${plain}` : plain;
}

/**
 * Positions the decimal point inside `digits` at `pointIndex`, counting from
 * the left. A non-positive index means the point belongs left of the first
 * digit, which is the case that produces leading zeros.
 */
function placeDecimalPoint(digits: string, pointIndex: number): string {
  if (pointIndex <= 0) return `0.${"0".repeat(-pointIndex)}${digits}`;
  if (pointIndex >= digits.length) return `${digits}${"0".repeat(pointIndex - digits.length)}`;
  return `${digits.slice(0, pointIndex)}.${digits.slice(pointIndex)}`;
}

/**
 * `String()` already drops trailing zeros, but expansion can reintroduce a
 * decimal point with nothing after it (`1e21` shifted back to an integer).
 * Removing the point in that case keeps `100` from becoming `100.`.
 */
function trimTrailingZeros(text: string): string {
  if (!text.includes(".")) return text;
  const trimmed = text.replace(/0+$/, "");
  return trimmed.endsWith(".") ? trimmed.slice(0, -1) : trimmed;
}
