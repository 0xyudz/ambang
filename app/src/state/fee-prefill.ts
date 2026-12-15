/**
 * The fee a screen should show for a pool, and where that number came from.
 *
 * ## Why this cannot be read straight off the snapshot
 *
 * A committed snapshot records what the API said, and for every Solana pool
 * sampled the API said `null` (Phase 0: 0 of 12 across 7 DEXes — `docs/gates.md`,
 * G2). That `null` is inside the hashed payload, so it is frozen evidence and
 * rewriting it would invalidate the hash that makes the file worth trusting.
 *
 * So the pre-fill is resolved at read time, from the same `config.feeTier`
 * table the snapshot builder used. Both call `core/fee/typical-tier.ts`; neither
 * owns a copy of the rule. Measured consequence of not doing this: the config
 * gained a `raydium-clmm` entry and the tracked Raydium pool still rendered
 * `fee tier —`, because its snapshot was written before the entry existed.
 *
 * ## The order, and why it is short
 *
 *   1. `snapshot.pool.feeTier` — a recorded value, so it wins outright.
 *   2. `typicalTier(dex, config)` — one commonly-used tier for the venue.
 *   3. `null` — the user types it, and the field says why it is empty.
 *
 * There is no step where a number is invented. A `0` here would read as a measured
 * zero-fee pool, which is a different claim from "nobody recorded this".
 *
 * ## Why the live path runs the same chain
 *
 * A live CoinGecko reading carries the same two facts the committed snapshot does: what the API
 * said about the fee (`poolFeePercentage`, absent for every Solana pool measured) and which venue
 * the pool trades on. The catalogue is a temporary copy of what the API serves, so the same pool
 * must show the same fee on either path — and it did not: the live form opened empty beside the
 * sentence "no typical tier recorded for this venue", which is false for a PumpSwap pool, because
 * the venue table has an entry for it. The chain is therefore shared, and both paths name the
 * result as a venue-typical estimate rather than the pool's own tier.
 */
import { typicalTier } from "../../../core/fee/typical-tier.js";
import { APP_CONFIG } from "./app-config.js";
import type { FeeTier } from "../../../core/types/pool-meta.js";
import type { Observed } from "../../../core/types/market-data.js";
import type { Snapshot } from "../../../core/types/snapshot.js";

export function prefillFeeTier(snapshot: Snapshot): FeeTier | null {
  const recorded = snapshot.pool.feeTier;
  if (recorded !== null) return recorded;

  return typicalTier(snapshot.pool.dex, APP_CONFIG.feeTier);
}

/**
 * The same chain for a live reading.
 *
 * ## Why the API's string is read here rather than in a component
 *
 * The unit boundary is the same one the snapshot builder sits on: the API expresses the fee as a
 * percentage (`"0.25"` means 0.25%) and the engine wants a fraction. Converting in a component
 * would be a second place that knows the unit.
 *
 * ## Why `null` still means the user types it
 *
 * `"0"` is a real measured value — zero-fee pools exist — so only an absent or unparseable string
 * falls through to the venue table. When the table has no entry either, the answer is `null` and
 * the field prints the reason it is empty.
 */
export function livePrefillFeeTier(
  apiPercent: Observed<string>,
  dex: string | null,
): FeeTier | null {
  const measured = measuredTier(apiPercent);
  if (measured !== null) return measured;

  return typicalTier(dex, APP_CONFIG.feeTier);
}

/** The API's percentage as a fraction, or `null` when it published none. */
function measuredTier(apiPercent: Observed<string>): FeeTier | null {
  if (!apiPercent.present || apiPercent.value.trim() === "") return null;

  const percentage = Number(apiPercent.value);
  if (!Number.isFinite(percentage) || percentage < 0) return null;

  return { value: percentage / 100, source: "api" };
}
