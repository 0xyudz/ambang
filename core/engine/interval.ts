/**
 * Turns a candle count into the span of time those candles cover.
 *
 * ## Why this module exists
 *
 * `lookbackDays` counts candles. On a daily series that is the same as days; on
 * an hourly series it is not, and the difference is not cosmetic. A 720-candle
 * hourly window reported as "720 days" overstates its own span by a factor of
 * 24, and every sentence built from that span — "cost threshold 34 days", "29%
 * of the window out of range" — inherits the error.
 *
 * The fix is not to rename the parameter. A rename would move `resultHash` for
 * every stored receipt, and the parameter genuinely is a candle count. The fix
 * is to stop letting anyone *assume* the interval, which this module does by
 * making the conversion explicit and the answer a fraction when it is one.
 *
 * ## Why days is not an integer
 *
 * A 42-candle hourly window is 1.75 days. Rounding it to 2 would make the
 * window look longer than it is, which is the direction of error that flatters a
 * position. Callers that need a whole-day figure for a label should format it;
 * they should not round here.
 */
import type { SeriesInterval } from "../types/series-interval.js";

/** Hours covered by one candle of each interval. */
const HOURS_PER_CANDLE: Readonly<Record<SeriesInterval, number>> = {
  day: 24,
  hour: 1,
};

/** Hours in one day. Named so the arithmetic below reads as a conversion. */
const HOURS_PER_DAY = 24;

/** Seconds in one hour, so `candleSeconds` is a conversion rather than a literal. */
const SECONDS_PER_HOUR = 3_600;

/**
 * Seconds covered by one candle of the given interval.
 *
 * A candle's timestamp labels the **start** of its bucket (see
 * `core/types/candle.ts`), so a daily candle at `t` closes at `t + 86_400` and an
 * hourly candle at `t` closes at `t + 3_600`. Anything that has to line two
 * series up — `core/engine/resolution/align-window.ts` does — needs that close
 * instant, and deriving it from this table is what keeps the two resolutions from
 * drifting apart.
 */
export function candleSeconds(interval: SeriesInterval): number {
  return HOURS_PER_CANDLE[interval] * SECONDS_PER_HOUR;
}

/**
 * Hours covered by `candles` candles of the given interval.
 *
 * A negative or non-finite count throws rather than returning a negative span:
 * a negative window is not a short window, it is a caller that lost track of
 * its own arithmetic, and it would silently invert every comparison downstream.
 */
export function spanHours(candles: number, interval: SeriesInterval): number {
  assertCandleCount(candles);
  return candles * HOURS_PER_CANDLE[interval];
}

/**
 * Days covered by `candles` candles of the given interval. May be fractional.
 *
 * See the module comment for why this is not rounded.
 */
export function spanDays(candles: number, interval: SeriesInterval): number {
  return spanHours(candles, interval) / HOURS_PER_DAY;
}

/**
 * Whole days covered, for a label that must read as an integer.
 *
 * Floors rather than rounds, because a span of 1.75 days is closer to one day
 * of coverage than to two and an overstated span is the error that makes a
 * position look better than it was. The fractional figure is still available
 * from `spanDays` for anything that needs it.
 */
export function wholeDays(candles: number, interval: SeriesInterval): number {
  return Math.floor(spanDays(candles, interval));
}

function assertCandleCount(candles: number): void {
  if (!Number.isFinite(candles) || candles < 0) {
    throw new RangeError(
      `spanHours: candles must be a non-negative finite number, got ${String(candles)}.`,
    );
  }
}
