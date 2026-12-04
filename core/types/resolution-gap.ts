import type { Bounds } from "../engine/range/bounds.js";

/**
 * The Resolution Gap: the same position, measured twice.
 *
 * ## The question this answers
 *
 * Every figure on the result card comes from daily candles, because that is what
 * the snapshot holds deepest. A daily candle gives four prices and one volume and
 * does not say *when* the price was at each, so a position that leaves its range
 * and comes back inside the same day is invisible to it: the close is inside, so
 * the day counts as in range and no rebalance is charged.
 *
 * This type carries both answers for **one identical position** — same entry
 * price, same bounds, same wall-clock window — so the difference between them is
 * resolution and nothing else. `align-window.ts` is what makes that true; without
 * it the two arms hold two different ranges and the gap is an artefact.
 *
 * ## Why the arms are whole summaries
 *
 * Patching only the exit count would be wrong, because resolution changes more
 * than the count. `fractionInRange` is measured per candle, so an hourly arm sees
 * the intraday path that a daily candle averages away, and the fee — which is
 * scaled by that fraction — moves with it. The two arms are therefore two full
 * engine runs, and every figure that differs is reported.
 *
 * Measured on the 2026-12-04 snapshots, the arms share `bounds`, `entryPrice` and
 * `spot` **exactly** at every width tested, which is what proves the comparison is
 * of one position rather than of two.
 */
export type ResolutionArm = {
  /** Closes measured: `24N` for the hourly arm, `N` for the daily one. */
  readonly candles: number;
  /** Mean fraction of each candle inside the bounds, or `null` for no closes. */
  readonly timeInRange: number | null;
  /** Rebalance decisions the series could see. */
  readonly exitCount: number;
  readonly rebalanceCost: number;
  /** Mid of the fee band: resolution changes the fee too, so it is compared. */
  readonly feeMid: number;
  readonly netUsd: number;
};

export type ResolutionGap = {
  /** Identical for both arms: this is what makes the comparison legitimate. */
  readonly bounds: Bounds;
  readonly entryPrice: number;
  /** Unix seconds. Both arms open here, at `entryPrice`. */
  readonly openedAt: number;
  /** Unix seconds. Both arms end here. */
  readonly endsAt: number;
  readonly daily: ResolutionArm;
  readonly hourly: ResolutionArm;
  /**
   * `(hourly - daily) * 100`. Positive means the daily series **understated**
   * time in range. `null` when either arm had no closes to measure.
   */
  readonly timeInRangeGapPp: number | null;
  /** `hourly.exitCount - daily.exitCount`: exits the daily series could not see. */
  readonly missedExits: number;
  /** Whether the two arms disagree about whether the position made money. */
  readonly netSignFlip: boolean;
  /**
   * Whether costs were charged into the nets. When false both nets exclude them,
   * so the gap is about counts and fee only — the screen must say that rather
   * than implying a rebalance cost of zero.
   */
  readonly costsIncluded: boolean;
};

/**
 * Why a gap could not be measured. Each value is a different thing to tell a
 * reader, and none of them is "zero".
 */
export type ResolutionUnavailable =
  | "no-hourly-series"
  | "hourly-starts-after-entry"
  | "hourly-ends-before-window"
  | "entry-price-disagrees"
  | "window-too-short"
  | "bounds-disagree"
  | "computation-failed";
