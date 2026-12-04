/**
 * The venue comparison, as data.
 *
 * ## What this feature is, and what it deliberately is not
 *
 * Ambang answers one question: *is my LP range right?* A venue comparison could
 * easily become a second question — *which venue should I use?* — and that would
 * be a recommendation the product refuses to make everywhere else.
 *
 * So the shape here has no winner field, no rank, no "best" and no score ordering.
 * It carries the same position run on each comparable venue, the figures each run
 * produced, and an exact decomposition of the one difference that can be explained
 * without a model: the fee. A reader who wants a recommendation will not find one,
 * and that is a design decision recorded in the type rather than in a comment.
 *
 * ## Why a refused venue is a value and not a filtered-out row
 *
 * If PancakeSwap silently disappeared from the list, a reader would conclude the
 * tool had compared two venues and found one missing — or worse, that it had
 * compared three and the third agreed. A refusal carries its reason so the panel
 * can print "USDT/USDC, not the same pair as SOL/USDC" and the reader learns
 * something true about the data.
 */
import type { FeeDecomposition } from "../engine/venues/fee-decomposition.js";
import type { ComparabilityRefusal } from "../engine/venues/comparability.js";

/** One venue's run of the position, or the reason it was not run. */
export type VenueRun =
  | {
      readonly kind: "compared";
      /** The venue id Coingecko uses, e.g. `orca`. */
      readonly dex: string | null;
      readonly poolName: string;
      readonly poolAddress: string;
      readonly date: string;
      /** The snapshot hash, so a reader can find the file this came from. */
      readonly snapshotHash: string;
      readonly entryPrice: number;
      readonly spot: number;
      readonly feeTier: number;
      /** `size / (tvl + size)`, the position's share of the pool's fee stream. */
      readonly share: number;
      readonly timeInRange: number | null;
      readonly exitCount: number;
      readonly feeMid: number;
      readonly netUsd: number;
      readonly healthTotal: number;
      readonly healthMax: number;
    }
  | {
      readonly kind: "refused";
      readonly dex: string | null;
      readonly poolName: string;
      readonly poolAddress: string;
      readonly date: string;
      readonly reason: VenueRefusal;
    };

/**
 * Why a venue was not compared.
 *
 * The first four are the data conditions from
 * `core/engine/venues/comparability.ts`. The last two are separate because they
 * are not properties of the comparison:
 *
 *   - `no-run`     — the engine could not produce a run at all, which on a short
 *                    series is the clamp refusing the window.
 *   - `no-fee-tier` — neither the snapshot nor the venue-typical table records a
 *                    tier, so there is no fee to compare. Inventing one would put
 *                    an unmeasured number in the largest term of the difference.
 */
export type VenueRefusal = ComparabilityRefusal | "no-run" | "no-fee-tier";

/**
 * The whole comparison.
 *
 * `decomposition` is `null` when the fee cannot be decomposed — both arms earned
 * nothing, or a factor is zero — and the panel says so rather than printing a
 * ratio against zero.
 */
export type VenueComparison = {
  /** The venue the card itself ran, which every other arm is compared against. */
  readonly reference: VenueRun;
  /** Every other venue in the catalogue, compared or refused, in a stable order. */
  readonly others: readonly VenueRun[];
  /** `others` relative to `reference`, or `null` when it cannot be decomposed. */
  readonly decomposition: FeeDecomposition | null;
  /** How many venues were actually compared, reference excluded. */
  readonly comparedCount: number;
  /** How many were refused, so the panel can say the list is partial. */
  readonly refusedCount: number;
};
