/**
 * What a set of observed candles actually contains, including what is missing from it.
 *
 * ## Why the gaps are a value and not an absence of rows
 *
 * The bridge returns hourly candles for roughly the last 48 hours. It does not
 * promise that every hour is present: an hour with no trades can come back with
 * no row at all. A table that simply lists the rows it received therefore shows a
 * *shorter* series than the window it claims to cover, and the reader has no way
 * to tell "the pool did nothing for four hours" from "the source returned four
 * hours fewer than the range asked for".
 *
 * Those are different findings and they lead to different decisions. So a missing
 * hour is computed as a **gap** and printed as one. It is never a zero row, and it
 * is never interpolated: `useHistoricalMarketData.ts` promises that no interval is
 * fabricated, and a synthesised candle would be exactly that.
 *
 * ## Why the statistics live here rather than in the panel
 *
 * A return computed across a gap is not a one-hour return. The price moved over
 * two hours, and printing that figure beside genuine one-hour returns would
 * misstate the volatility by exactly the amount the gap hides. `periodReturns`
 * therefore contributes nothing for a pair of candles that is not exactly one
 * hour apart, and `returnsUsed` states how many returns the figure was actually
 * computed from — so a volatility of zero over two returns cannot be read as a
 * quiet market.
 *
 * Keeping this out of the component is also what makes it testable: the panels
 * are rendered from hand-built values in the test suite, and a rule that only
 * exists inside a `useMemo` cannot be asserted.
 */
import type { Candle } from "../../../../core/types/candle.js";

/** The bucket width the bridge returns, in seconds. */
export const HOUR_SECONDS = 3600;

/** One stretch of hours the response did not carry, between two observed candles. */
export type CandleGap = {
  /** The last observed hour before the gap. */
  readonly afterTs: number;
  /** The first observed hour after the gap. */
  readonly beforeTs: number;
  /** How many whole hours are missing between them. Never less than one. */
  readonly missingHours: number;
};

/** Everything the panels print about the observed series, computed once. */
export type CandleStats = {
  readonly count: number;
  readonly minClose: number;
  readonly maxClose: number;
  readonly avgClose: number;
  /** Standard deviation of one-hour returns, or `null` when none could be formed. */
  readonly volatility: number | null;
  /** How many one-hour returns the volatility was computed from. */
  readonly returnsUsed: number;
  readonly gaps: readonly CandleGap[];
  /** The total hours the response did not carry, summed over every gap. */
  readonly missingHours: number;
};

/**
 * The stretches of hours the response did not carry.
 *
 * Only forward steps larger than one bucket are gaps. A response that arrives out
 * of order, or a duplicated bucket, produces a step of zero or less and is not a
 * gap — reporting one would invent missing hours out of a sorting problem.
 */
export function findGaps(candles: readonly Candle[]): readonly CandleGap[] {
  const gaps: CandleGap[] = [];

  for (let index = 1; index < candles.length; index += 1) {
    const previous = candles[index - 1]!;
    const current = candles[index]!;
    const stepHours = Math.round((current[0] - previous[0]) / HOUR_SECONDS);

    if (stepHours <= 1) continue;
    gaps.push({ afterTs: previous[0], beforeTs: current[0], missingHours: stepHours - 1 });
  }

  return gaps;
}

/**
 * The one-hour returns that can honestly be formed.
 *
 * A pair that is not exactly one bucket apart is skipped, because the change it
 * spans covers more than one hour and would be reported as though it did not.
 * A zero close is skipped too: it is a division by zero rather than a return, and
 * a zero price is far more likely to be a bad row than a real one.
 */
export function periodReturns(candles: readonly Candle[]): readonly number[] {
  const returns: number[] = [];

  for (let index = 1; index < candles.length; index += 1) {
    const previous = candles[index - 1]!;
    const current = candles[index]!;
    if (current[0] - previous[0] !== HOUR_SECONDS) continue;

    const base = previous[4];
    if (base === 0) continue;
    returns.push((current[4] - base) / base);
  }

  return returns;
}

/** The population standard deviation of the returns, or `null` when there are none. */
function volatilityOf(returns: readonly number[]): number | null {
  if (returns.length === 0) return null;

  const mean = returns.reduce((total, value) => total + value, 0) / returns.length;
  const variance =
    returns.reduce((total, value) => total + (value - mean) ** 2, 0) / returns.length;
  return Math.sqrt(variance);
}

/**
 * Every statistic the OHLCV panel prints, over the candles that are present.
 *
 * Returns `null` for an empty series so a caller has one absence to handle rather
 * than a shape full of zeroes. A zero average close is a claim about the price; an
 * absent series is not.
 */
export function candleStats(candles: readonly Candle[]): CandleStats | null {
  if (candles.length === 0) return null;

  const closes = candles.map((candle) => candle[4]);
  const returns = periodReturns(candles);
  const gaps = findGaps(candles);

  return {
    count: candles.length,
    minClose: Math.min(...closes),
    maxClose: Math.max(...closes),
    avgClose: closes.reduce((total, close) => total + close, 0) / closes.length,
    volatility: volatilityOf(returns),
    returnsUsed: returns.length,
    gaps,
    missingHours: gaps.reduce((total, gap) => total + gap.missingHours, 0),
  };
}

/**
 * The oldest timestamp a range keeps, or `null` when the range keeps everything.
 *
 * `null` hours is the "all available" range. It must not be read as "zero hours"
 * and it must not be turned into a number here: the only honest cutoff for "all
 * the candles the bridge returned" is no cutoff at all.
 *
 * The window is **inclusive of both ends**, so `hours` buckets span `hours - 1` steps: "last
 * 12 hours" is the bucket at `newestTs` plus the eleven before it. Subtracting a full `hours`
 * instead would keep thirteen, and the coverage row would then read "13 of ~12 hours" — a
 * range that over-delivers by one hour looks like a rounding quirk rather than the off-by-one
 * it is.
 */
export function cutoffFor(newestTs: number | null, hours: number | null): number | null {
  if (newestTs === null || hours === null) return null;
  return newestTs - (hours - 1) * HOUR_SECONDS;
}

/** How many hourly buckets an observed window spans, inclusive of both ends. */
export function observedHours(oldestTs: number | null, newestTs: number | null): number | null {
  if (oldestTs === null || newestTs === null) return null;
  return Math.max(1, Math.round((newestTs - oldestTs) / HOUR_SECONDS) + 1);
}

/**
 * The candles split into runs of consecutive hours.
 *
 * ## Why a chart cannot be one line
 *
 * A price chart joins consecutive points with a stroke, and a stroke between two candles four
 * hours apart draws a straight line through hours the source never reported. That line is not
 * a summary of the data — it is a price the market did not print, and a reader reading a
 * support level off it is reading a value nothing measured. `findGaps` already computes where
 * those stretches are for the table; this splits the series so the drawing and the gap rows
 * cannot disagree about where the holes are.
 *
 * The split is on "exactly one bucket forward", which is a slightly wider test than `findGaps`
 * uses: a duplicate bucket or an out-of-order row is a sorting problem rather than a gap, and it
 * is not drawn as a gap — but two candles at the same timestamp cannot be joined by a line
 * either, so they are separate runs. Drawing is the stricter reader of the same array, and being
 * stricter can only remove a stroke, never invent one.
 *
 * A run of one candle is kept rather than dropped: a lone observed hour between two gaps is
 * still an observation, and the chart renders it as a dot so it cannot be mistaken for a
 * continuous stretch.
 *
 * ## Why the bucket width is a parameter
 *
 * This defaulted to `HOUR_SECONDS` and was called with the daily token series. Every step in a
 * daily series is 86,400 seconds, so every candle became its own run and a 30-day series drew as
 * 30 dots — the chart was not wrong about the data, it was wrong about the bucket, and the
 * picture said "nothing here is continuous" about a series that was. The caller knows its own
 * bucket (`coverage.timeframe` on the wire), so it says so.
 */
export function candleRuns(
  candles: readonly Candle[],
  stepSeconds: number = HOUR_SECONDS,
): readonly (readonly Candle[])[] {
  const runs: Candle[][] = [];

  for (const candle of candles) {
    const current = runs[runs.length - 1];
    const previous = current?.[current.length - 1];

    if (previous !== undefined && candle[0] - previous[0] === stepSeconds) {
      current!.push(candle);
      continue;
    }

    runs.push([candle]);
  }

  return runs;
}
