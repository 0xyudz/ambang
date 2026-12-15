/**
 * A Cross-Venue comparison side built from a live market record.
 *
 * ## Why a live pool needs its own side builder
 *
 * A committed side is assembled from a `DiscoverRow`: a snapshot for the mechanism, a fee
 * tier, a recorded series, and a pool address to look up mints by. A live pool has none of
 * those files. What it has is a market record that states its own token addresses, its own
 * venue and its own figures — which is enough to be one side of a comparison and not enough
 * to be the other.
 *
 * Writing that as a branch inside the committed builder would mean one function whose fields
 * come from two different places depending on which argument happened to be present, which is
 * how a live pool ends up borrowing a committed pool's mechanism.
 *
 * ## Why the mechanism is `null` and never inferred from the venue
 *
 * `PoolSide.mechanism` is `snapshot.pool.type`. A live record does not carry one. `raydium-clmm`
 * looks like it names a mechanism, and promoting a venue's name into one is exactly the
 * inference R41 refuses — so the cell says "Not recorded" and the table's Source row says the
 * side is live, which together tell the reader why.
 *
 * ## Why the mints are read from the record
 *
 * `data/tokens.json` is the recorded mint map, and a pool outside the catalogue has no entry in
 * it. But the live record carries `baseToken.address` and `quoteToken.address` — the provider's
 * own statement of which two tokens the pool pairs, read at the same time as the figures. That
 * is the same class of evidence as the recorded map (provider-sourced, not on-chain verified),
 * so identity can be decided from it rather than staying unknown.
 *
 * This does *not* make identity stronger than it was. It makes it available where it was
 * previously absent, and `verifyIdentity` still refuses when two sides disagree.
 */
import { marketMetrics } from "./cross-venue-live-metrics.js";
import type { PoolSide } from "./cross-venue-comparison-result.js";
import type { PoolMints, RecordedPair } from "./cross-venue-comparison.js";
import type { TokenPair } from "./cross-venue-pairs.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

/** The two tickers a live record reports, upper-cased, or `null` when either is missing. */
export function pairOfRecord(record: MarketPoolRecord): TokenPair | null {
  if (!record.baseToken.present || !record.quoteToken.present) return null;

  const base = record.baseToken.value.symbol;
  const quote = record.quoteToken.value.symbol;
  if (base === null || quote === null) return null;

  return { base: base.toUpperCase(), quote: quote.toUpperCase() };
}

/**
 * Why a live record could not name its pair.
 *
 * Never empty, because it is printed as the reason the comparison cannot start. The last case
 * is separate from the first two: the tokens *did* resolve, so the gap is the ticker rather
 * than the relationship, and the mints are still usable for identity.
 */
export function pairReason(record: MarketPoolRecord): string {
  if (!record.baseToken.present) return record.baseToken.reason;
  if (!record.quoteToken.present) return record.quoteToken.reason;

  return (
    "The provider included both token resources but reported no symbol for at least one side, " +
    "so the pair cannot be named. A comparison is chosen by ticker, so this pool cannot open one."
  );
}

/** The two mint addresses a live record reports, or `null` when a side did not resolve. */
export function mintsOfRecord(record: MarketPoolRecord): RecordedPair | null {
  if (!record.baseToken.present || !record.quoteToken.present) return null;

  return {
    baseMint: record.baseToken.value.address,
    quoteMint: record.quoteToken.value.address,
  };
}

/** Whether a live record names the pair the reader asked for, in either order. */
export function matchesLive(record: MarketPoolRecord, pair: TokenPair): boolean {
  const recorded = pairOfRecord(record);
  if (recorded === null) return false;

  return (
    (recorded.base === pair.base.toUpperCase() && recorded.quote === pair.quote.toUpperCase()) ||
    (recorded.base === pair.quote.toUpperCase() && recorded.quote === pair.base.toUpperCase())
  );
}

/**
 * The mints each side can prove: recorded first, live second.
 *
 * Recorded entries win where both exist, because the committed map is what an earlier
 * verification ran against and rewriting it from a fresh read would make two comparisons of the
 * same pool disagree. A live entry is added only where nothing was recorded.
 */
export function mergeMints(
  recorded: PoolMints,
  livePools: readonly MarketPoolRecord[],
): PoolMints {
  const merged = new Map(recorded);

  for (const record of livePools) {
    if (merged.has(record.poolAddress)) continue;
    const pair = mintsOfRecord(record);
    if (pair !== null) merged.set(record.poolAddress, pair);
  }

  return merged;
}

/** One comparison side, assembled from a live market record. */
export function buildLiveSide(record: MarketPoolRecord): PoolSide {
  return {
    poolAddress: record.poolAddress,
    poolName: nameOf(record),
    dexName: record.dex.present ? record.dex.value : "Unknown venue",
    mechanism: null,
    readings: marketMetrics(record),
    source: "live",
  };
}

/** The pool's display name, falling back to its pair and then to its address. */
function nameOf(record: MarketPoolRecord): string {
  if (record.name.present) return record.name.value;

  const pair = pairOfRecord(record);
  return pair === null ? record.poolAddress : `${pair.base} / ${pair.quote}`;
}
