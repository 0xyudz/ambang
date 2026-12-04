/**
 * The trading-hours profile: when a pool's volume actually happens.
 *
 * ## Why this exists at all
 *
 * The fee estimate is `volume * feeTier * share * fractionInRange`, and
 * `fractionInRange` treats a day's price span as if time were spread evenly across
 * it. That assumption is only as good as the assumption underneath it: that a
 * day's volume is also spread evenly. For a pool whose volume lands in four hours,
 * it is not.
 *
 * So the honest thing to publish beside the fee is **when the volume was**. A
 * reader who sees "40% of this pool's volume happens between 13:00 and 16:00 UTC"
 * can judge for themselves how much a single daily close can say about the fee.
 *
 * ## Why this is not a claim about stocks
 *
 * The lane exists because tokenized equities concentrate volume around the US
 * session, and the measurement confirms it — but the same measurement on a
 * stablecoin pool (PancakeSwap USDT/USDC, 77.4% in its top four hours) is *more*
 * concentrated than any stock pool measured. So the panel reports the profile and
 * never says "this is a stock pattern". Concentration is a property of the pool,
 * not of the asset class, and pretending otherwise would be the exact kind of
 * inference this product refuses to make.
 */

/** One UTC hour of the day, with the volume that landed in it. */
export type HourBucket = {
  /** 0..23, UTC. */
  readonly hour: number;
  readonly volumeUsd: number;
  /** How many hourly candles contributed. */
  readonly candles: number;
  /** Volume per candle, so an hour with more observations is not favoured. */
  readonly meanVolumeUsd: number;
  /** Of the volume in the buckets that qualified. */
  readonly share: number;
};

export type TradingHoursProfile = {
  /** Ascending by hour, so the chart draws left to right without sorting. */
  readonly buckets: readonly HourBucket[];
  readonly totalVolumeUsd: number;
  readonly candleCount: number;
  /** The busiest hours by mean volume, most first. */
  readonly topHours: readonly HourBucket[];
  /** Volume share of `topHours`. */
  readonly topShare: number;
  /** Hours counted from the busiest until half the volume is covered. */
  readonly hoursToHalf: number;
  readonly peak: HourBucket;
  readonly quiet: HourBucket;
  /** `peak.meanVolumeUsd / quiet.meanVolumeUsd`. */
  readonly ratio: number;
};

/**
 * Why the profile could not be built.
 *
 * Each is a different statement, and the panel prints which one. `no-hourly-series`
 * is the ordinary case for an older snapshot: `series.hour` is optional, and the
 * 2026-12-02 recordings do not carry it.
 */
export type TradingHoursUnavailable =
  | "no-hourly-series"
  | "too-few-candles"
  | "no-volume"
  | "too-few-hours";

export type HourProfileOutcome =
  | { readonly kind: "profile"; readonly profile: TradingHoursProfile }
  | { readonly kind: "unavailable"; readonly reason: TradingHoursUnavailable };
