/**
 * One timestamp format, parsed strictly, because `Date.parse` is too forgiving.
 *
 * ## The defect this closes
 *
 * `Date.parse("2026-02-30T00:00:00Z")` does not fail. It returns the instant for
 * **March 2**, so a record carrying an impossible date is silently treated as a
 * real observation two days later. For a freshness rule that is the worst kind of
 * bug: the evidence looks *newer* than it is, and nothing in the pipeline notices.
 *
 * `Date.parse` also accepts forms that differ between engines — `2026-12-03`,
 * `2026-12-03T00:00`, `2026-12-03 00:00:00Z` — so two machines can disagree about
 * whether the same string is even a timestamp. A hash that covers a timestamp has
 * to cover a form that is parsed the same way everywhere.
 *
 * ## The rule
 *
 * Accepted: `YYYY-MM-DDTHH:MM:SSZ`, with an optional `.S`, `.SS` or `.SSS`
 * fraction. Nothing else. The round-trip check then rejects the strings that match
 * the pattern but do not name a real instant — `2026-02-30`, `2026-13-01`,
 * `2026-12-03T24:00:00Z`.
 *
 * Rejected on purpose: a numeric offset (`+02:00`). One zone, one spelling. A
 * receipt that hashed an offset-bearing timestamp would need every verifier to
 * normalise it the same way, and there is no reason to take that risk when the
 * producer controls the format.
 */

const STRICT_INSTANT =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/;

/**
 * True when `value` is a string naming a real instant in the one accepted form.
 *
 * Written as a type predicate so a caller can narrow without a cast.
 */
export function isStrictInstant(value: unknown): value is string {
  if (typeof value !== "string") return false;

  const parts = STRICT_INSTANT.exec(value);
  if (parts === null) return false;

  return namesARealInstant(parts);
}

/**
 * The round-trip half of the check.
 *
 * `Date.UTC` rolls impossible components forward — February 30 becomes March 2,
 * hour 24 becomes the next day — so comparing every component back is what turns
 * "matched the pattern" into "matched the calendar".
 */
function namesARealInstant(parts: RegExpExecArray): boolean {
  const year = Number(parts[1]);
  const month = Number(parts[2]);
  const day = Number(parts[3]);
  const hour = Number(parts[4]);
  const minute = Number(parts[5]);
  const second = Number(parts[6]);
  const millisecond = millisecondsOf(parts[7]);

  const stamp = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
  const parsed = new Date(stamp);

  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day &&
    parsed.getUTCHours() === hour &&
    parsed.getUTCMinutes() === minute &&
    parsed.getUTCSeconds() === second
  );
}

/** `.5` means 500 ms, not 5: the fraction is a fraction of a second. */
function millisecondsOf(fraction: string | undefined): number {
  if (fraction === undefined) return 0;

  return Number(fraction.padEnd(3, "0"));
}
