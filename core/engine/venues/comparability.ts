/**
 * Whether two snapshots describe the same position, and why not when they do not.
 *
 * ## Why this check exists at all
 *
 * A venue comparison is only meaningful if the two runs answer the same question.
 * Two of the three committed snapshots trade **SOL/USDC** — Orca and Raydium — and
 * the third trades **USDT/USDC**. Running the same size and width on the third and
 * printing the three figures side by side would be a comparison of two different
 * assets, and the numbers would look perfectly ordinary while meaning nothing.
 *
 * Measured on the 2026-12-04 snapshots, Orca and Raydium share all 30 timestamps of
 * a 30-day window and their entry prices differ by **0.0048%**. That is the same
 * position observed by two venues. PancakeSwap's entry price is `0.9948` against
 * Orca's `95.59` — a different pair, and no amount of matching parameters makes it
 * comparable.
 *
 * ## Why the pair is read from the name and not from token addresses
 *
 * `PoolMeta` records no token addresses. The only pair information in a committed
 * snapshot is `pool.name` — `"SOL / USDC"` — which is Coingecko's own label for the
 * pool. That is a weaker source than an address, so the check compares the
 * normalised label and refuses when it cannot be read. It never assumes two pools
 * are the same pair because they share a venue or a price magnitude.
 *
 * ## Why entry-price proximity is a second, independent gate
 *
 * Even with matching labels, two snapshots could describe the same pair over
 * different windows, and then the entry prices would differ by however much the
 * asset moved. Comparing them would attribute a price move to the venue. The
 * tolerance is stated as a fraction of the range width, because a 0.5% entry
 * difference is immaterial on a ±30% range and decisive on a ±1% one.
 */

/** How far apart two entry prices may be, as a fraction of the range half-width. */
export const ENTRY_PRICE_TOLERANCE_OF_WIDTH = 0.1;

/** A pool pair, normalised so `"SOL / USDC"` and `"SOL/USDC"` agree. */
export type PoolPair = {
  readonly base: string;
  readonly quote: string;
};

/**
 * Reads `"SOL / USDC"` into its two symbols.
 *
 * Returns `null` rather than a guess when the label has no separator: a name like
 * `"SOL-USDC"` is plausible and a name like `"Staked SOL"` is not a pair at all,
 * and inventing a split for either would let the comparison proceed on a label
 * nobody verified.
 */
export function parsePair(name: string): PoolPair | null {
  const parts = name.split("/").map((part) => part.trim().toUpperCase());
  if (parts.length !== 2) return null;

  const [base = "", quote = ""] = parts;
  if (base === "" || quote === "") return null;

  return { base, quote };
}

/**
 * Whether two pairs are the same market.
 *
 * Order-sensitive: `SOL/USDC` and `USDC/SOL` are the same market with the price
 * inverted, and a snapshot's candles are denominated in whichever order Coingecko
 * chose. Comparing them without inverting one series would compare `95.59` against
 * `0.0105` and call it a venue difference.
 */
export function samePair(a: PoolPair, b: PoolPair): boolean {
  return a.base === b.base && a.quote === b.quote;
}

/**
 * Why a candidate venue could not be compared against the reference.
 *
 * These four are all properties of the **data**. The fifth reason a venue can be
 * missing — the engine refusing to run at all — is not a comparison failure, so it
 * lives on the wider type in `core/types/venue-comparison.ts` rather than here.
 */
export type ComparabilityRefusal =
  | "pair-unreadable"
  | "pair-differs"
  | "entry-price-disagrees"
  | "bounds-disagree";

export type ComparabilityInput = {
  readonly referencePair: PoolPair | null;
  readonly candidatePair: PoolPair | null;
  readonly referenceEntryPrice: number;
  readonly candidateEntryPrice: number;
  readonly widthPct: number;
};

/**
 * The pair half of the check, which needs no engine run.
 *
 * Split out so a caller can refuse a different market before spending a simulation
 * on it — and so the reason a reader sees is the pair, not whatever else happened
 * to be missing from that snapshot.
 */
export function pairComparability(
  referencePair: PoolPair | null,
  candidatePair: PoolPair | null,
): ComparabilityRefusal | null {
  if (referencePair === null || candidatePair === null) return "pair-unreadable";
  if (!samePair(referencePair, candidatePair)) return "pair-differs";
  return null;
}

/**
 * Whether a candidate run is the same position as the reference run.
 *
 * The order of the checks is the order of the claims: an unreadable label makes
 * every later check meaningless, and a different pair makes the entry-price check
 * meaningless because the two prices are not in the same market.
 */
export function comparability(input: ComparabilityInput): ComparabilityRefusal | null {
  const pairRefusal = pairComparability(input.referencePair, input.candidatePair);
  if (pairRefusal !== null) return pairRefusal;

  const divergence = Math.abs(input.candidateEntryPrice - input.referenceEntryPrice);
  const allowed = (input.referenceEntryPrice * input.widthPct * ENTRY_PRICE_TOLERANCE_OF_WIDTH) / 100;

  if (divergence > allowed) return "entry-price-disagrees";
  return null;
}
