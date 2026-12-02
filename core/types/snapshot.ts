import type { Candle } from "./candle.js";
import type { PoolMeta } from "./pool-meta.js";

/**
 * A recorded API response, frozen to disk, so a result can be reproduced without
 * calling Coingecko again.
 *
 * The point of a snapshot is that a judge can take the file, the parameters and
 * the hash, and check the arithmetic themselves. That only works if the snapshot
 * contains everything the engine read and nothing it did not.
 */

/** One API request that contributed data. Key is never recorded. */
export type Provenance = {
  /** Endpoint path, e.g. `/onchain/networks/solana/pools/{pool}/ohlcv/day`. */
  readonly path: string;
  readonly params: Readonly<Record<string, string | number>>;
  readonly fetchedAt: string;
  readonly status: number;
};

export type SnapshotSeries = {
  readonly day: readonly Candle[];
};

export type Snapshot = {
  readonly schemaVersion: string;
  readonly network: "solana";
  readonly pool: PoolMeta;
  /** ISO8601, when the data was fetched. Outside the hash: the hash covers data, not the clock. */
  readonly fetchedAt: string;
  readonly provenance: readonly Provenance[];
  readonly series: SnapshotSeries;
  /** sha256 of the canonical form of everything above except this field. */
  readonly canonicalHash: string;
};

/**
 * One row of `data/snapshots/index.json`, so the UI can offer a pool's recorded
 * days without listing the directory.
 */
export type SnapshotIndexEntry = {
  readonly pool: string;
  readonly poolName: string;
  readonly date: string;
  readonly canonicalHash: string;
  readonly candleCount: number;
  readonly oldestCandle: string | null;
  readonly newestCandle: string | null;
};
