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
 */
import { typicalTier } from "../../../core/fee/typical-tier.js";
import { APP_CONFIG } from "./app-config.js";
import type { FeeTier } from "../../../core/types/pool-meta.js";
import type { Snapshot } from "../../../core/types/snapshot.js";

export function prefillFeeTier(snapshot: Snapshot): FeeTier | null {
  const recorded = snapshot.pool.feeTier;
  if (recorded !== null) return recorded;

  return typicalTier(snapshot.pool.dex, APP_CONFIG.feeTier);
}
