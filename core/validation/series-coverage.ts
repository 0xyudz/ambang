/**
 * What a series' holes cost an analysis, measured rather than refused.
 *
 * ## Why there is no threshold and no refusal here
 *
 * This module used to be described as the counterpart of `core/validation/hourly-gap.ts`,
 * which refused a whole run when the hourly series had a hole wider than a deployment
 * threshold. That module is gone: no simulation calculation reads the hourly series
 * (`simulate` is index-based over `series.day`), so the threshold was gating a calculation on
 * data it never read.
 *
 * What remains is the question every real analysis asks: "given these holes, which
 * calculations are still sound". It has no threshold and no refusal. A 70-hour hole does not
 * make a six-month series unusable; it makes *some* calculations over that window unsound and
 * leaves the rest intact. Answering it with a number would mean either refusing datasets that
 * support most questions, or inventing a number, and both are the arbitrariness the mission
 * names.
 *
 * So this module measures and describes. It returns findings, and the caller turns them into
 * limitations on a verdict that stays available.
 *
 * ## Why a hole is never filled
 *
 * Interpolating — repeating the last close, averaging neighbours, forward-filling — invents
 * prices no venue printed, and every fee, IL and range figure computed from them is fiction.
 * The product rule is that a missing value is reported with a reason rather than replaced by a
 * confident one. So this module reports the hole and does not produce a row for it.
 *
 * ## Why "observed" and "provider-generated" are different claims
 *
 * CoinGecko's OHLCV endpoint omits empty intervals by default and can be asked to include them
 * with `include_empty_intervals`. A row that comes back for an empty interval is **generated
 * by the provider**, not observed on a venue: the provider had no trade to report and wrote a
 * row saying so. That is a real and useful thing to know, and it is not the same as an hour in
 * which trades happened at a flat price.
 *
 * The distinction matters because a reader counting "hours the price held this level" would
 * count a generated row as a quiet hour. Measured, a generated row is a flat OHLC with zero
 * volume — and a genuinely quiet hour on a thin pool has exactly the same shape. So this
 * module **never asserts** that a flat row was generated: it reports the shape it found and
 * says the two cannot be told apart from the data. Claiming otherwise would be inventing a
 * provider guarantee the API does not document.
 */
import type { Candle } from "../types/candle.js";
import type { SeriesInterval } from "../types/series-interval.js";

/**
 * The one-line summary of what a hole costs, for a caller that has not measured one yet.
 *
 * Asserted by test so a surface cannot reword it into something weaker. `seriesLimitations`
 * produces the measured version, which names the actual hole; this is the general statement.
 */
export const GAP_LIMITATION =
  "The series has missing intervals. Calculations that assume continuous coverage — time in " +
  "range over the gap, volatility, and hours-at-price counts — cannot be made across them, " +
  "and no value was invented for the missing buckets.";

/** Seconds in one hour: the bucket width an hourly series is expected to step by. */
const HOUR_SECONDS = 3_600;

/**
 * The nominal bucket width for each interval the product records.
 *
 * Reuses `SeriesInterval` rather than declaring a local union: a second union would drift the
 * first time an interval was added, and the drift would show up as a series this module
 * silently treated as daily.
 */
const BUCKET_SECONDS: Readonly<Record<SeriesInterval, number>> = {
  day: 86_400,
  hour: HOUR_SECONDS,
};

/** One hole in a series, as a value a caller can render. */
export type SeriesGap = {
  /** Index of the row *after* the hole, so a reader can open the file and count. */
  readonly index: number;
  /** Width of the hole in seconds. */
  readonly gapSeconds: number;
  /** How many whole buckets are missing between the two rows. */
  readonly missingBuckets: number;
  /** The timestamp of the first row after the hole, Unix seconds. */
  readonly timestamp: number;
};

/**
 * Every hole wider than one bucket, in row order.
 *
 * A gap of exactly one bucket is a contiguous series and is not reported. A backwards or
 * duplicate timestamp is not a hole and is not reported here either — `describeCandleProblems`
 * owns those, and calling one a gap would describe a corrupt file as a sparse one.
 */
export function findSeriesGaps(
  candles: readonly Candle[],
  interval: SeriesInterval,
): readonly SeriesGap[] {
  const width = BUCKET_SECONDS[interval];
  const gaps: SeriesGap[] = [];

  for (let index = 1; index < candles.length; index += 1) {
    const gapSeconds = candles[index]![0] - candles[index - 1]![0];
    if (gapSeconds <= width) continue;

    gaps.push({
      index,
      gapSeconds,
      missingBuckets: Math.floor(gapSeconds / width) - 1,
      timestamp: candles[index]![0],
    });
  }

  return gaps;
}

/**
 * The largest hole, or `null` when the series is contiguous or too short to have one.
 *
 * Used for the one-sentence summary; `findSeriesGaps` is used when a caller needs them all.
 */
export function largestSeriesGap(
  candles: readonly Candle[],
  interval: SeriesInterval,
): SeriesGap | null {
  return findSeriesGaps(candles, interval).reduce<SeriesGap | null>(
    (worst, gap) => (worst === null || gap.gapSeconds > worst.gapSeconds ? gap : worst),
    null,
  );
}

/**
 * A row whose shape is consistent with a provider-generated empty interval.
 *
 * ## What this does and does not establish
 *
 * The test is: zero volume, and all four prices equal. A row like that carries no observation
 * — no trade moved the price and no volume was recorded. It is exactly what a provider writes
 * for an interval it has no data for, and it is also exactly what a genuinely quiet hour on a
 * thin pool looks like.
 *
 * So this function answers "is this row empty of observation", which is a fact about the row.
 * It does **not** answer "did the provider generate this", which is a fact about the provider's
 * behaviour that the API does not document and this module must not invent. The name says
 * `flat`, not `synthetic`, for that reason.
 */
export function isFlatRow(candle: Candle): boolean {
  const [, open, high, low, close, volume] = candle;

  return volume === 0 && open === high && high === low && low === close;
}

/** How many rows in the series are empty of observation. */
export function countFlatRows(candles: readonly Candle[]): number {
  return candles.reduce((count, candle) => (isFlatRow(candle) ? count + 1 : count), 0);
}

/**
 * What the holes and flat rows mean for an analysis, as sentences a reader can act on.
 *
 * Empty when the series is contiguous and holds no flat rows: there is nothing to warn about,
 * and a warning that always fires is a warning nobody reads.
 */
export function seriesLimitations(
  candles: readonly Candle[],
  interval: SeriesInterval,
): readonly string[] {
  const limitations: string[] = [];
  const gaps = findSeriesGaps(candles, interval);

  if (gaps.length > 0) limitations.push(gapSentence(gaps, interval));

  const flat = countFlatRows(candles);
  if (flat > 0) limitations.push(flatSentence(flat, candles.length));

  return limitations;
}

/**
 * The hole sentence, naming the largest hole and how many there are.
 *
 * Both numbers matter: one 70-hour hole and forty 2-hour holes are the same total absence and
 * very different datasets, and a reader deciding whether a window is usable needs to know
 * which they have.
 */
function gapSentence(gaps: readonly SeriesGap[], interval: SeriesInterval): string {
  const worst = gaps.reduce((left, right) => (right.gapSeconds > left.gapSeconds ? right : left));
  const hours = Math.round(worst.gapSeconds / HOUR_SECONDS);

  return (
    `The series has ${String(gaps.length)} missing ${interval} interval(s); the widest is ` +
    `${String(worst.missingBuckets)} ${interval}(s) (${String(hours)}h) before row ` +
    `${String(worst.index)}. Calculations that assume continuous coverage — time in range over ` +
    "the hole, volatility, and hours-at-price counts — cannot be made across it. No value was " +
    "invented for the missing buckets."
  );
}

/**
 * The flat-row sentence, which deliberately does not claim the rows were generated.
 *
 * A reader is told both readings the shape supports, because the data cannot choose between
 * them: the rows may be intervals the provider had no data for, or genuinely quiet intervals
 * on this pool. Treating either as certain would be the fabrication this product forbids.
 */
function flatSentence(flat: number, total: number): string {
  return (
    `${String(flat)} of ${String(total)} rows carry zero volume with open, high, low and close ` +
    "all equal, so they record no observation. The provider may have generated them for " +
    "intervals it had no trades for, or the pool may genuinely have been quiet — the data " +
    "cannot tell the two apart. They are not counted as activity."
  );
}
