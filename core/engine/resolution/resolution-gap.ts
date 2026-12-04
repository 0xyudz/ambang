/**
 * The Resolution Gap, as one pure comparison of two engine runs.
 *
 * ## What it compares, and what it deliberately does not
 *
 * It compares the same position measured twice: once on the daily closes the
 * product shows, once on the hourly closes over the same span. Both runs share
 * one entry price and therefore one `Bounds`, which `align-window.ts` establishes
 * and `resolution-gap.ts` re-checks rather than assumes.
 *
 * It does not claim the hourly answer is the truth. Hourly candles are still
 * aggregates: a price that left and returned inside an hour is invisible to them
 * too. The hourly arm is a **lower bound on how wrong the daily arm is**, and the
 * wording must carry that — "at least" rather than "exactly".
 *
 * ## Why the bounds check is a hard refusal
 *
 * `computeBounds(entry, widthPct)` is deterministic, so two runs over two series
 * agree on bounds exactly when they agree on the entry price. If they do not, the
 * two outputs describe two different positions and every difference between them
 * is meaningless. Returning a gap anyway would be the exact confound this feature
 * was built to avoid — the first attempt at measuring it reported a 4.96% entry
 * difference as if it were a resolution effect. So a mismatch is a value, not a
 * number, and the screen says which check failed.
 */
import type { Bounds } from "../range/bounds.js";
import type { SimulateOutput } from "../../types/simulate-io.js";
import type { ResolutionArm, ResolutionGap, ResolutionUnavailable } from "../../types/resolution-gap.js";

export type ResolutionGapInput = {
  readonly daily: SimulateOutput;
  readonly hourly: SimulateOutput;
  readonly openedAt: number;
  readonly endsAt: number;
  readonly costsIncluded: boolean;
};

export type ResolutionGapResult =
  | { readonly kind: "gap"; readonly gap: ResolutionGap }
  | { readonly kind: "unavailable"; readonly reason: ResolutionUnavailable };

/**
 * Compares the two runs, or explains why they are not the same position.
 *
 * The checks run cheapest first and each one has its own reason, because "the two
 * runs disagreed" is not something a reader can act on while "they did not share
 * an entry price" is.
 */
export function resolutionGap(input: ResolutionGapInput): ResolutionGapResult {
  const reason = firstDisagreement(input.daily, input.hourly);
  if (reason !== null) return { kind: "unavailable", reason };

  const daily = armOf(input.daily);
  const hourly = armOf(input.hourly);

  return {
    kind: "gap",
    gap: {
      bounds: input.daily.bounds,
      entryPrice: input.daily.entryPrice,
      openedAt: input.openedAt,
      endsAt: input.endsAt,
      daily,
      hourly,
      timeInRangeGapPp: gapPp(daily.timeInRange, hourly.timeInRange),
      missedExits: hourly.exitCount - daily.exitCount,
      netSignFlip: signed(daily.netUsd) !== signed(hourly.netUsd),
      costsIncluded: input.costsIncluded,
    },
  };
}

/**
 * The first thing that makes the two runs incomparable, or `null`.
 *
 * Entry price is checked before bounds: they cannot disagree independently, and
 * naming the entry price is what a reader can verify against the two series
 * themselves.
 */
function firstDisagreement(daily: SimulateOutput, hourly: SimulateOutput): ResolutionUnavailable | null {
  if (daily.entryPrice !== hourly.entryPrice) return "entry-price-disagrees";
  if (!sameBounds(daily.bounds, hourly.bounds)) return "bounds-disagree";

  return null;
}

function sameBounds(left: Bounds, right: Bounds): boolean {
  return left.lower === right.lower && left.upper === right.upper;
}

function armOf(output: SimulateOutput): ResolutionArm {
  return {
    candles: output.summary.daysSimulated,
    timeInRange: output.summary.timeInRange,
    exitCount: output.summary.exitCount,
    rebalanceCost: output.summary.rebalanceCost,
    feeMid: output.summary.fee.mid,
    netUsd: output.summary.netUsd,
  };
}

/** `(hourly - daily) * 100`, or `null` when either side has no closes. */
function gapPp(daily: number | null, hourly: number | null): number | null {
  if (daily === null || hourly === null) return null;
  return (hourly - daily) * 100;
}

/**
 * Whether a net is a profit or a loss, with zero counted as a profit.
 *
 * Zero is not a flip: a position that ends exactly flat and one that ends a cent
 * down are different, but calling that a sign flip would make the finding fire on
 * rounding.
 */
function signed(value: number): boolean {
  return value >= 0;
}
