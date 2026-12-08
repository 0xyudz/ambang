/**
 * Upstream provenance, in the shape the market-data contract requires.
 *
 * ## Why this conversion exists rather than reusing `Provenance`
 *
 * `Provenance` (in `core/types/snapshot.ts`) records what a snapshot builder
 * sent, and it is inside the snapshot's hash. That record must not change shape:
 * a receipt fixture is pinned to it. The market-data contract additionally needs
 * to say *which upstream* answered and *when the observation happened*, because
 * a live reading and a committed file can otherwise be confused for one another.
 *
 * So this is a conversion, not a replacement. The snapshot path keeps
 * `Provenance`; the live path gets `MarketProvenance`; both are produced by the
 * same `createRecordingClient` decorator, so neither can drift from the request
 * that was actually made.
 *
 * ## Why `sourceTimestamp` is `null` here
 *
 * The recording client stamps *arrival*, which is a fact about our read. The
 * upstream's own observation instant is a different fact and is not on the
 * provenance list — it is on the record (a candle's timestamp, a trade's
 * `block_timestamp`, a pool's `pool_created_at`). Setting it here from the
 * arrival time would make the two indistinguishable, which is exactly the
 * conflation the contract forbids.
 */
import type { MarketProvenance } from "../core/types/market-data.js";
import type { Provenance } from "../core/types/snapshot.js";

/** The one upstream this foundation reads. Named, not inferred from a URL. */
export const COINGECKO_SOURCE_ID = "coingecko-onchain";

/** Converts recorded calls into contract provenance entries. */
export function toMarketProvenance(recorded: readonly Provenance[]): readonly MarketProvenance[] {
  return recorded.map((entry) => ({
    sourceId: COINGECKO_SOURCE_ID,
    path: entry.path,
    params: entry.params,
    retrievedAt: entry.fetchedAt,
    sourceTimestamp: null,
    status: entry.status,
  }));
}

/**
 * The instant the latest contributing call arrived.
 *
 * Used as the record's `retrievedAt` when the record's freshness is classified.
 * Taking the *latest* rather than the first is deliberate: a record assembled
 * from several calls is only as fresh as its newest input, and calling it fresh
 * on the strength of an early page would overstate it.
 */
export function latestRetrievedAt(provenance: readonly MarketProvenance[]): string | null {
  let latest: string | null = null;

  for (const entry of provenance) {
    if (latest === null || entry.retrievedAt > latest) latest = entry.retrievedAt;
  }

  return latest;
}
