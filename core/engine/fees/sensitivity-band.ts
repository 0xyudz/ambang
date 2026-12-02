/**
 * The three-number fee band that is the only fee figure allowed on screen.
 *
 * ## The problem
 *
 * TVL history does not exist in the Coingecko API. `reserve_in_usd` is a single
 * current snapshot, so projecting fees over 90 days requires assuming today's TVL
 * held for 90 days. That assumption is wrong often enough that one number would
 * be misleading, and the fix is not to hide it: it is to always show the band.
 *
 * ## The inversion that this module exists to get right
 *
 * A **larger** TVL means a **smaller** share, so **less** fee. Halving TVL
 * increases your share and therefore increases the fee. Measured here at
 * `size = $1,000`, `tvl = $100,000`, `volume = $500,000/day`, `feeTier = 0.30%`:
 *
 * ```
 * tvl x 0.5  ->  share 0.01960784  ->  $29.41/day
 * tvl x 1.0  ->  share 0.00990099  ->  $14.85/day
 * tvl x 2.0  ->  share 0.00497512  ->  $ 7.46/day
 * ```
 *
 * So the factor order and the value order are **reversed**. `low` is the fee at
 * the *high* TVL assumption. The implementation computes all three and sorts
 * them, rather than labelling them by factor, because getting this backwards
 * would silently invert every band on screen.
 *
 * ## How wide the band is, and why it is not always 4x
 *
 * The ratio between the ends is bounded by `highFactor / lowFactor` = 4, and only
 * approaches it when the position is small relative to TVL. Measured at
 * `size = $1,000`:
 *
 * ```
 * tvl $100      -> band ratio 1.14
 * tvl $1,000    -> band ratio 2.00
 * tvl $10,000   -> band ratio 3.50
 * tvl $1,000,000 -> band ratio 3.99
 * ```
 *
 * A position large relative to the pool has a share close to 1 under every
 * assumption, so the band collapses. That is honest: when you are most of the
 * pool, a wrong TVL estimate barely changes your share.
 *
 * ## What the band does not cover
 *
 * Only the share effect is modelled. Volume is held fixed, so the band does not
 * reflect that a thinner pool usually also has less volume — the two effects push
 * in opposite directions and modelling the second would be guessing. The
 * methodology page must say exactly that: the band varies TVL, not volume, and
 * not the fraction of TVL that is active.
 */
import type { Candle } from "../../types/candle.js";
import type { Bounds } from "../range/bounds.js";
import { computeFeeSeries } from "./daily-fee.js";
import { shareOfPool } from "./share-of-pool.js";

export type FeeBand = {
  readonly low: number;
  readonly mid: number;
  readonly high: number;
  readonly tvlAssumed: { readonly low: number; readonly mid: number; readonly high: number };
};

export type FeeBandParams = {
  readonly feeTier: number;
  readonly sizeUsd: number;
};

export type TvlFactors = {
  readonly low: number;
  readonly high: number;
};

export type FeeBandInput = {
  readonly candles: readonly Candle[];
  readonly params: FeeBandParams;
  readonly tvlUsd: number;
  readonly bounds: Bounds;
  readonly factors: TvlFactors;
};

/**
 * The mid assumption is always the observed TVL, so it carries no factor.
 *
 * `1` rather than a factor from config: "the TVL the API reported" is not a
 * tunable, and putting it in config would invite someone to move the centre of
 * the band away from the only measurement there is.
 */
const MID_FACTOR = 1;

/**
 * One entry per TVL assumption, before sorting.
 *
 * Kept as a local shape rather than exported: the sorted band is the public
 * contract, and exposing the unsorted intermediate would invite a caller to
 * index it by factor and reintroduce the inversion.
 */
type Assumption = {
  readonly factor: number;
  readonly total: number;
  readonly daily: readonly number[];
};

/** Per-day fee values, already ordered low/mid/high like the totals. */
export type DailyFeeBand = {
  readonly low: number;
  readonly mid: number;
  readonly high: number;
};

export type FeeBandSeries = {
  readonly band: FeeBand;
  readonly daily: readonly DailyFeeBand[];
};

export function computeFeeBand(input: FeeBandInput): FeeBand {
  return computeFeeBandSeries(input).band;
}

/**
 * The band totals **and** the per-day values, ordered the same way.
 *
 * The ordering is decided once, on the totals, and then applied to every day.
 * Sorting each day independently would be the obvious implementation and it is
 * wrong: on a day where the low-TVL assumption happened to earn less, that day's
 * `low` would come from a different TVL than the previous day's, and the band
 * would no longer describe one consistent assumption per edge. A band is only
 * meaningful if its three edges are three fixed scenarios.
 */
export function computeFeeBandSeries(input: FeeBandInput): FeeBandSeries {
  assertInput(input);

  const assumptions: readonly Assumption[] = [
    input.factors.low,
    MID_FACTOR,
    input.factors.high,
  ].map((factor) => ({ factor, ...seriesAtFactor(input, factor) }));

  // Sorted by total fee, not by factor. A larger TVL pays less, so the two
  // orders are reversed; sorting here is what makes `low <= mid <= high` true by
  // construction instead of by an assumption about the caller's config.
  const sorted = [...assumptions].sort((a, b) => a.total - b.total);

  // Indexed rather than destructured: `assumptions` is a three-element literal,
  // so these are known present, but `tsc` only knows the array's length is
  // `number`. A cast to a 3-tuple would silence that check and break the moment
  // someone adds a fourth assumption.
  const low = sorted[0]!;
  const mid = sorted[1]!;
  const high = sorted[2]!;

  return {
    band: {
      low: low.total,
      mid: mid.total,
      high: high.total,
      tvlAssumed: {
        low: input.tvlUsd * low.factor,
        mid: input.tvlUsd * mid.factor,
        high: input.tvlUsd * high.factor,
      },
    },
    daily: low.daily.map((value, index) => ({
      low: value,
      mid: mid.daily[index]!,
      high: high.daily[index]!,
    })),
  };
}

/** Fee series over the window under one TVL assumption. */
function seriesAtFactor(
  input: FeeBandInput,
  factor: number,
): { readonly total: number; readonly daily: readonly number[] } {
  const tvl = input.tvlUsd * factor;
  const share = shareOfPool(input.params.sizeUsd, tvl);
  return computeFeeSeries(
    input.candles,
    { feeTier: input.params.feeTier, share },
    input.bounds,
  );
}

function assertInput(input: FeeBandInput): void {
  if (!Number.isFinite(input.tvlUsd) || input.tvlUsd < 0) {
    throw new RangeError(
      `computeFeeBand: tvlUsd must be a non-negative finite number, got ${String(input.tvlUsd)}.`,
    );
  }

  if (!Number.isFinite(input.params.sizeUsd) || input.params.sizeUsd <= 0) {
    throw new RangeError(
      `computeFeeBand: params.sizeUsd must be a positive finite number, ` +
        `got ${String(input.params.sizeUsd)}.`,
    );
  }

  for (const [name, factor] of [
    ["low", input.factors.low],
    ["high", input.factors.high],
  ] as const) {
    if (!Number.isFinite(factor) || factor <= 0) {
      throw new RangeError(
        `computeFeeBand: factors.${name} must be a positive finite number, got ${String(factor)}.`,
      );
    }
  }
}
