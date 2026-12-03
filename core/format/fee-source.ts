/**
 * What the product is allowed to claim about where a fee number came from.
 *
 * ## Why this is a module and not three literals
 *
 * The label was written out in three places — `core/format/assumptions.ts`,
 * `PoolRow.tsx` and `FeeTierField.tsx` — and all three said "from the DEX
 * default". Three copies of one claim is three chances to fix two of them.
 *
 * ## Why the wording changed
 *
 * The claim was wrong, and the fix is not cosmetic. Checked against the venues'
 * own documentation on 2026-12-03:
 *
 *   - Raydium CLMM publishes **four** tiers (0.01%, 0.05%, 0.25%, 1%), each bound
 *     to an `AmmConfig` chosen at pool creation.
 *     <https://docs.raydium.io/products/clmm/fees>
 *   - Orca publishes tiers from 0.01% to 2% and states that "each fee tier for a
 *     token pair operates as a separate pool".
 *     <https://docs.orca.so/liquidity/concepts/ticks-and-fees>
 *   - PancakeSwap v3 on Solana lists **seventeen** tiers from 0.01% to 4%.
 *     <https://docs.pancakeswap.finance/welcome-to-pancakeswap/how-to-guides/get-started-sol/solana-faq>
 *
 * So there is no such thing as "the DEX default" for a concentrated pool. A
 * `dexDefaults` entry is one tier a venue *commonly* uses, and the actual pool may
 * sit in any of the others. Calling it a default told the user their number was
 * the pool's number. It is not, and the difference is the whole fee line.
 *
 * The source value stays `"dex-default"` because it is a wire format: it is in
 * committed snapshots and in receipts already stamped. Only the sentence changed.
 */
import type { FeeTierSource } from "../types/pool-meta.js";

/**
 * The clause that follows the figure, for a sentence.
 *
 * Reads as `fee tier 0.30% — a typical tier for this venue, not your pool's tier`.
 */
export const FEE_SOURCE_CLAIM: Readonly<Record<FeeTierSource, string>> = {
  api: "measured by Coingecko",
  "dex-default": "a typical tier for this venue, not your pool's tier",
  user: "from your input",
};

/**
 * The same provenance in a parenthetical, for a table cell.
 *
 * Short enough to sit beside a figure in a row, and still refuses to call a
 * typical tier a default.
 */
export const FEE_SOURCE_SHORT: Readonly<Record<FeeTierSource, string>> = {
  api: "from the API",
  "dex-default": "a typical tier for this venue",
  user: "from your input",
};
