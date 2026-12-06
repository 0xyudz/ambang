/**
 * The UTC day a tape covers, and the second filter that enforces it.
 *
 * ## Why `from` and `to` cannot be the same day
 *
 * `trades/range` requires `from` strictly earlier than `to`. Measured live:
 *
 * ```
 * from=2026-12-03  to=2026-12-03
 *   -> HTTP 400 "Invalid range: from must be earlier than to."
 * ```
 *
 * So a one-day tape has to ask for `from = date, to = date + 1`.
 *
 * ## Why that makes a second filter mandatory
 *
 * Both bounds are **inclusive**, and `to` is inclusive to the exact timestamp, not
 * to the start of the day. Measured live on Orca, page one of
 * `from=2026-12-03, to=2026-12-04`:
 *
 * ```
 * 300 rows, 21 of them stamped 2026-12-04T00:00:00Z
 * ```
 *
 * Those 21 rows belong to the next day. The recorded tape for `2026-12-03`
 * therefore contained $22,507 of volume that the day's candle never saw, and every
 * figure derived from it inherited that. `isOnUtcDay` is the filter that removes
 * them, and it is applied to the timestamp rather than trusted to the query.
 *
 * ## Why the filter is on the timestamp string, not a date object
 *
 * The API returns `2026-12-04T00:00:00Z` — a fixed-width ISO string whose first ten
 * characters are the UTC date. Slicing those is exact, while `new Date(...)` would
 * reintroduce a timezone decision into a comparison that has none.
 */

/**
 * A day in milliseconds.
 *
 * This was `86_400` — the number of *seconds* — and adding it to a millisecond
 * timestamp moved the date by 86.4 seconds, which rounds to the same calendar day.
 * `dayAfter("2026-12-03")` therefore returned `"2026-12-03"`, and the request would
 * have been rejected by the API for `from === to`. The unit tests in
 * `tests/unit/engine/tape/tape-window.test.ts` caught it on the first run.
 */
const MILLISECONDS_PER_DAY = 86_400_000;

/** The one date shape the endpoint accepts, and the only one this module accepts. */
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The next calendar day, as `YYYY-MM-DD`.
 *
 * Throws on anything that is not a real date, and the check is a **round trip**
 * rather than a `Number.isNaN` test: `Date.parse` normalises an impossible day like
 * `2026-02-30` into March 2nd instead of returning `NaN`, so a tape would be recorded
 * for a day that never happened. Rendering the parsed instant back to `YYYY-MM-DD`
 * and comparing it to the argument catches that, because the two disagree.
 */
export function dayAfter(date: string): string {
  if (!DAY_PATTERN.test(date)) {
    throw new RangeError(`dayAfter: ${JSON.stringify(date)} is not a YYYY-MM-DD date.`);
  }

  const start = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(start) || new Date(start).toISOString().slice(0, 10) !== date) {
    throw new RangeError(`dayAfter: ${JSON.stringify(date)} is not a real calendar day.`);
  }

  return new Date(start + MILLISECONDS_PER_DAY).toISOString().slice(0, 10);
}

/**
 * Whether a trade timestamp falls on `date` in UTC.
 *
 * `false` for a missing or short timestamp: an unreadable stamp is not evidence
 * that the trade belongs to the day being recorded.
 */
export function isOnUtcDay(timestamp: string | null | undefined, date: string): boolean {
  if (typeof timestamp !== "string" || timestamp.length < 10) return false;
  return timestamp.slice(0, 10) === date;
}
