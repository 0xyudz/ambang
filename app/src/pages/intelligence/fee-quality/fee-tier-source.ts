/**
 * Where the fee tier on the Fee Quality screen actually came from.
 *
 * ## The defect this exists to prevent
 *
 * The card read `snapshot.pool.feeTier?.source`. On the committed PancakeSwap snapshot that field
 * is `null` — the API published no tier for any Solana pool (G2: 0 of 12 across 7 DEXes) — so
 * opening `#/intelligence-fees?pool=…&fee=0.0005&…` rendered a card reading `0.05%` with the note
 * "Its provenance was not recorded with the snapshot."
 *
 * That sentence is false. The 0.05% was the link's own `fee` key, read verbatim by
 * `readFeeFraction` and handed to `buildParams`; the snapshot had nothing to do with it. The card
 * exists to tell a measured tier from an assumed one from a typed one, and it was reporting the
 * reader's own input as unknown provenance — the one answer that is never right when a number is
 * on screen.
 *
 * ## Why the answer is computed rather than read
 *
 * `SimParams` carries `feeTier` as a bare number, so the source is not in the position. It is
 * recoverable from which step produced it, and there are only two steps:
 *
 *   1. **The link named a position.** `resultParams` reads `fee` straight from the query, so the
 *      tier is the reader's own — `"user"`, whatever the snapshot says.
 *   2. **The link named none.** `defaultPosition` calls `prefillFeeTier`, so the source is that
 *      function's own `FeeTier.source`: `"api"` when the snapshot recorded one, `"dex-default"`
 *      when the venue's table supplied it, and `null` when neither has one (in which case no
 *      position is built and this screen never renders a tier at all).
 *
 * This mirrors `positionParams` rather than re-deciding it: the same branch on `request`, and the
 * same `prefillFeeTier` call, so the claim cannot disagree with the number it describes.
 */
import { prefillFeeTier } from "../../../state/fee-prefill.js";
import type { FeeTierSource } from "../../../../../core/types/pool-meta.js";
import type { Snapshot } from "../../../../../core/types/snapshot.js";

export function feeTierSourceOf(
  snapshot: Snapshot,
  fromLink: boolean,
): FeeTierSource | null {
  // A link's `fee` key is read by `readFeeFraction` and used verbatim, so the reader supplied it.
  if (fromLink) return "user";

  return prefillFeeTier(snapshot)?.source ?? null;
}
