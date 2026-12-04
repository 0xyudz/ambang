/**
 * Why two venues pay different fees for the same position, as three factors.
 *
 * ## The identity this rests on
 *
 * `computeFeeSeries` sums `volume_t * feeTier * share * fractionInRange_t`, and
 * `feeTier` and `share` do not vary by day. So for one arm:
 *
 * ```
 * fee = feeTier * share * sum(volume_t * fractionInRange_t)
 * ```
 *
 * and the ratio between two arms is exactly
 *
 * ```
 * feeA / feeB = (tierA / tierB) * (shareA / shareB) * (inRangeVolumeA / inRangeVolumeB)
 * ```
 *
 * Each factor is a measurement, not an estimate, and the product reproduces the
 * observed ratio to floating-point precision. Verified on the committed
 * 2026-12-04 snapshots at four widths and three lookbacks: the largest deviation
 * between the product of the factors and the measured fee ratio was `4.3e-14`
 * percent.
 *
 * ## The finding, which is the opposite of the obvious guess
 *
 * A thinner pool gives a position a **larger share**, so the naive expectation is
 * that the thinner venue pays more. Measured at ±10% over 90 days, size $1,000:
 *
 * ```
 * Orca    TVL $17.77 M   share 0.00563%   in-range volume $  8.4 M   fee $752.74
 * Raydium TVL $ 5.37 M   share 0.01861%   in-range volume $  2.1 M   fee $507.96
 * ```
 *
 * Orca's share is **0.30x** Raydium's, and Orca still pays **1.48x** the fee —
 * because it sees **4.08x** the in-range volume at **1.2x** the tier. The depth
 * that dilutes the position is the same depth that brings the volume.
 *
 * That is why this is three factors and not a winner: which venue is "better"
 * depends on which of the three a reader believes will hold. The product states
 * the factors and refuses to rank them.
 *
 * ## What is deliberately not decomposed
 *
 * The `net` difference is **not** decomposed this way. Fee is a clean product;
 * net also carries IL, entry cost, exit cost and rebalance cost, and the IL term
 * depends on the entry price, which differs slightly between venues by
 * construction. Splitting net into additive factors would be a different and much
 * weaker claim — the factors would not multiply out, and a reader could not check
 * the arithmetic. The panel prints both nets and lets the fee decomposition explain
 * the part that is exactly explainable.
 */
import { fractionInRange } from "../range/fraction-in-range.js";
import type { Candle } from "../../types/candle.js";
import type { Bounds } from "../range/bounds.js";

/** The three factors whose product is the fee ratio, plus the ratio itself. */
export type FeeDecomposition = {
  /** `tierA / tierB`. */
  readonly tierFactor: number;
  /** `shareA / shareB`. */
  readonly shareFactor: number;
  /** `inRangeVolumeA / inRangeVolumeB`. */
  readonly volumeFactor: number;
  /** The product of the three, which must equal the measured fee ratio. */
  readonly product: number;
  /** The measured fee ratio, so a caller can assert `product` against it. */
  readonly measured: number;
};

export type VenueArmFee = {
  readonly feeTier: number;
  readonly share: number;
  readonly feeMid: number;
  readonly candles: readonly Candle[];
  readonly bounds: Bounds;
};

/**
 * Volume that was actually earning fees, over the window.
 *
 * A candle outside the range contributes nothing, and a candle partly inside
 * contributes its volume times the fraction of its price span that overlapped —
 * the same `fractionInRange` the engine uses. Reusing it is what makes the
 * decomposition exact rather than approximate.
 */
export function inRangeVolume(candles: readonly Candle[], bounds: Bounds): number {
  let total = 0;
  for (const candle of candles) total += candle[5] * fractionInRange(candle, bounds);
  return total;
}

/**
 * The decomposition of `a`'s fee relative to `b`'s.
 *
 * Both arms must have a positive in-range volume and a positive fee, because a
 * ratio against zero is not a factor a reader can interpret. A position that was
 * never in range earns nothing at either venue, and the honest statement there is
 * "both earned nothing", not a ratio of infinities.
 */
export function decomposeFee(a: VenueArmFee, b: VenueArmFee): FeeDecomposition | null {
  const volumeA = inRangeVolume(a.candles, a.bounds);
  const volumeB = inRangeVolume(b.candles, b.bounds);

  if (!isDecomposable(a, b, volumeA, volumeB)) return null;

  const tierFactor = a.feeTier / b.feeTier;
  const shareFactor = a.share / b.share;
  const volumeFactor = volumeA / volumeB;

  return {
    tierFactor,
    shareFactor,
    volumeFactor,
    product: tierFactor * shareFactor * volumeFactor,
    measured: a.feeMid / b.feeMid,
  };
}

/**
 * Every term of both ratios must be strictly positive.
 *
 * Written as a table rather than a chain of `||` because six chained conditions put
 * the function over the complexity budget, and because a table names each term: a
 * reader can see *which* factor made the ratio impossible instead of only that one
 * of them did.
 */
function isDecomposable(a: VenueArmFee, b: VenueArmFee, volumeA: number, volumeB: number): boolean {
  const terms: readonly (readonly [string, number])[] = [
    ["a.feeTier", a.feeTier],
    ["b.feeTier", b.feeTier],
    ["a.share", a.share],
    ["b.share", b.share],
    ["a.feeMid", a.feeMid],
    ["b.feeMid", b.feeMid],
    ["volumeA", volumeA],
    ["volumeB", volumeB],
  ];

  return terms.every(([, value]) => Number.isFinite(value) && value > 0);
}
