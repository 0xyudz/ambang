/**
 * Builds the trading-hours profile from an hourly candle series.
 *
 * ## Why the mean, not the sum
 *
 * An hour's total volume depends on how many candles landed in it, and the
 * hourly series is not perfectly contiguous: measured on MU/USDC, 42 of 999 gaps
 * were two hours and 9 were three, so some UTC hours hold 38 candles and others
 * 44. Ranking by total would therefore rank the hours that happen to appear more
 * often. Ranking by **volume per candle** compares like with like, and the share
 * is still taken from the totals so the percentages sum to 1.
 *
 * ## Why the top four, and why that number is measured
 *
 * `TOP_HOURS` is 4 because the measurement separates cleanly there. On the five
 * pools measured on 2026-12-04 the top four hours hold 29.4%–77.4% of volume,
 * while `hoursToHalf` ranges from 1 to 9. A larger set would blur the difference
 * and a smaller one would make a 24-hour market look concentrated by construction.
 *
 * ## Why a thin series is refused rather than described
 *
 * With fewer than `MIN_CANDLES` there is not enough evidence for an hourly shape,
 * and a profile from 12 candles would look exactly as authoritative as one from
 * 1000. The refusal is a value so the panel can print the reason.
 */
import type { Candle } from "../../types/candle.js";
import type {
  HourBucket,
  HourProfileOutcome,
  TradingHoursProfile,
  TradingHoursUnavailable,
} from "../../types/trading-hours.js";

/** Hours ranked in `topHours`. Chosen from measurement; see the module comment. */
export const TOP_HOURS = 4;
/** Below this, an hourly shape is arithmetic on too little evidence. */
export const MIN_CANDLES = 100;
/** Fewer populated hours than this and "the busiest hour" is not a shape. */
export const MIN_HOURS = 12;

const HOURS_PER_DAY = 24;
const SECONDS_PER_HOUR = 3600;

/**
 * Profiles `candles`, or says why it cannot.
 *
 * `candles` is the hourly series. A `null` series means the snapshot did not
 * record one, which is a different statement from an empty one — so the caller
 * passes `null` rather than `[]`.
 */
export function tradingHoursProfile(
  candles: readonly Candle[] | null | undefined,
): HourProfileOutcome {
  if (candles === null || candles === undefined) {
    return { kind: "unavailable", reason: "no-hourly-series" };
  }
  if (candles.length < MIN_CANDLES) {
    return { kind: "unavailable", reason: "too-few-candles" };
  }

  const tallied = tallyHours(candles);
  const refusal = refusalFor(tallied.totals, tallied.counts);
  if (refusal !== null) return { kind: "unavailable", reason: refusal };

  return { kind: "profile", profile: assemble(tallied.totals, tallied.counts, candles.length) };
}

/** Per-hour volume totals and observation counts, indexed by UTC hour. */
type Tally = {
  readonly totals: readonly number[];
  readonly counts: readonly number[];
};

/**
 * Adds each candle's volume to its UTC hour's slot.
 *
 * A candle whose timestamp cannot name an hour is skipped rather than folded into
 * hour 0 — hour 0 is a real hour, and a candle with no time would inflate it.
 */
function tallyHours(candles: readonly Candle[]): Tally {
  const totals = new Array<number>(HOURS_PER_DAY).fill(0);
  const counts = new Array<number>(HOURS_PER_DAY).fill(0);

  for (const candle of candles) {
    const hour = utcHour(candle[0]);
    if (hour === null) continue;
    totals[hour] = (totals[hour] ?? 0) + candle[5];
    counts[hour] = (counts[hour] ?? 0) + 1;
  }

  return { totals, counts };
}

/**
 * The first reason the tally cannot describe a trading day, or `null`.
 *
 * Two separate refusals live here because they answer different questions: how
 * many hours carry any data at all, and whether those hours carry any volume. A
 * series with 12 populated hours and zero volume is not the same finding as one
 * with three populated hours.
 */
function refusalFor(
  totals: readonly number[],
  counts: readonly number[],
): TradingHoursUnavailable | null {
  const populated = counts.filter((count) => count > 0).length;
  if (populated < MIN_HOURS) return "too-few-hours";

  const totalVolumeUsd = totals.reduce((sum, value) => sum + value, 0);
  if (!Number.isFinite(totalVolumeUsd) || totalVolumeUsd <= 0) return "no-volume";

  return null;
}

/** The profile, from a tally already known to be describable. */
function assemble(
  totals: readonly number[],
  counts: readonly number[],
  candleCount: number,
): TradingHoursProfile {
  const totalVolumeUsd = totals.reduce((sum, value) => sum + value, 0);
  const buckets = buildBuckets(totals, counts, totalVolumeUsd);
  const ranked = [...buckets].sort((left, right) => right.meanVolumeUsd - left.meanVolumeUsd);
  const topHours = ranked.slice(0, TOP_HOURS);
  const peak = ranked[0]!;
  const quiet = ranked[ranked.length - 1]!;

  return {
    buckets,
    totalVolumeUsd,
    candleCount,
    topHours,
    topShare: topHours.reduce((sum, bucket) => sum + bucket.share, 0),
    hoursToHalf: countToHalf(ranked, totalVolumeUsd),
    peak,
    quiet,
    ratio: ratioOf(peak, quiet),
  };
}

/** One bucket per populated hour, ascending by hour. */
function buildBuckets(
  totals: readonly number[],
  counts: readonly number[],
  totalVolumeUsd: number,
): readonly HourBucket[] {
  const buckets: HourBucket[] = [];
  for (let hour = 0; hour < HOURS_PER_DAY; hour += 1) {
    const candles = counts[hour] ?? 0;
    if (candles === 0) continue;
    const volumeUsd = totals[hour] ?? 0;
    buckets.push({
      hour,
      volumeUsd,
      candles,
      meanVolumeUsd: volumeUsd / candles,
      share: volumeUsd / totalVolumeUsd,
    });
  }
  return buckets;
}

/**
 * How many hours, from the busiest down, cover half the volume.
 *
 * The smallest number that reaches half, so a market with one dominant hour
 * reports 1 rather than 12. Ties are broken by the sort above, which is stable
 * enough for this purpose: the value is a count, not an ordering claim.
 */
function countToHalf(ranked: readonly HourBucket[], totalVolumeUsd: number): number {
  let running = 0;
  for (let index = 0; index < ranked.length; index += 1) {
    running += ranked[index]!.volumeUsd;
    if (running >= totalVolumeUsd / 2) return index + 1;
  }
  return ranked.length;
}

/**
 * The busiest-to-quietest ratio, or `Infinity` when the quietest hour traded
 * nothing.
 *
 * `Infinity` is returned rather than a large number because it is the truth: the
 * caller must handle it, and `formatRatio` refuses it rather than printing
 * `Infinityx`. The copy module renders that case as "no volume in the quietest
 * hour" instead of a factor.
 */
function ratioOf(peak: HourBucket, quiet: HourBucket): number {
  if (quiet.meanVolumeUsd <= 0) return Number.POSITIVE_INFINITY;
  return peak.meanVolumeUsd / quiet.meanVolumeUsd;
}

/** The UTC hour a candle's bucket starts in, or `null` for an unusable timestamp. */
function utcHour(ts: number): number | null {
  if (!Number.isFinite(ts) || ts <= 0) return null;
  const hour = Math.floor(ts / SECONDS_PER_HOUR) % HOURS_PER_DAY;
  return hour >= 0 && hour < HOURS_PER_DAY ? hour : null;
}
