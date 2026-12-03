/**
 * The venue-typical tier: a starting point, never a claim about a pool.
 *
 * ## Why this is in `core/` and not in the adapter
 *
 * It used to live only inside `resolveFeeTier` in
 * `adapters/coingecko/mappers/fee-tier.ts`, which was correct while the fee was
 * resolved once, when the snapshot was written. It is not enough now: a committed
 * snapshot records what the API said, and for every Solana pool sampled that was
 * `null` (Phase 0, 0 of 12 across 7 DEXes). The snapshot is hashed, so that `null`
 * is frozen evidence and must not be rewritten.
 *
 * The consequence is that the browser needs the same lookup at *read* time, to
 * pre-fill the configurator. The browser may not import `adapters/coingecko/`
 * (that layer holds the API key), so the lookup has to live below both of them.
 * Putting it here means one definition of "what a typical tier is", used by the
 * snapshot builder and by the form.
 *
 * ## Why it returns a `FeeTier` and not a number
 *
 * The source is part of the value. A caller that received a bare `0.0025` could
 * print it without saying where it came from, and that is the exact failure this
 * module exists to prevent. `FEE_SOURCE_CLAIM` in `core/format/fee-source.ts`
 * then decides how to describe it.
 *
 * ## The number is not "the DEX default"
 *
 * No venue here has one fee. Raydium CLMM publishes four tiers, Orca nine and
 * states that each tier for a pair is a separate pool, PancakeSwap v3 on Solana
 * seventeen. So this is one commonly-used tier for a venue, and the UI says
 * "a typical tier for this venue, not your pool's tier" rather than implying the
 * pool charges it. Sources are cited in `core/format/fee-source.ts`.
 */
import type { FeeTier } from "../types/pool-meta.js";

export type TypicalTierConfig = {
  readonly dexDefaults: Readonly<Record<string, number>>;
};

/**
 * The configured tier for a Coingecko DEX id, or `null` when none is recorded.
 *
 * `null` is a real answer: PancakeSwap's tier is pair-specific and no measurement
 * for the tracked pool exists, so the product asks the user instead of inventing a
 * number. A `0` would read as a measured zero-fee pool, which is a different claim.
 */
export function typicalTier(dex: string | null, config: TypicalTierConfig): FeeTier | null {
  if (dex === null) return null;

  const value = config.dexDefaults[dex];
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;

  return { value, source: "dex-default" };
}
