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
  /**
   * Exactly the parameters that were sent, values untouched.
   *
   * `boolean` is in the union because some parameters (`include_empty_intervals`)
   * are genuinely boolean. Stringifying them here would make the recorded request
   * differ from the request that was made, and provenance that is merely close to
   * the truth is worse than none.
   */
  readonly params: Readonly<Record<string, string | number | boolean>>;
  readonly fetchedAt: string;
  readonly status: number;
};

/**
 * The recorded series, one per interval.
 *
 * `hour` is **optional** on purpose. A pool created three weeks ago has no
 * hourly history beyond a few hundred rows, and a snapshot that refused to be
 * written without it would make every young pool unrecordable. A missing key
 * means "not recorded", which the UI must render as a reason rather than as an
 * empty series: an empty series and an unrecorded one look identical to a chart
 * and mean different things to a reader.
 */
export type SnapshotSeries = {
  readonly day: readonly Candle[];
  readonly hour?: readonly Candle[];
};

export type Snapshot = {
  readonly schemaVersion: string;
  readonly network: "solana";
  readonly pool: PoolMeta;
  /**
   * ISO8601 UTC, when the data was fetched.
   *
   * **Inside** the hash. An earlier version of this comment claimed the hash
   * covers data and not the clock; that was wrong and would have made two
   * fetches of genuinely different data collide. Pinning the moment is part of
   * the claim the snapshot makes, so a re-fetch produces a different hash — and
   * that is the correct outcome, because the data changed.
   */
  readonly fetchedAt: string;
  readonly provenance: readonly Provenance[];
  readonly series: SnapshotSeries;
  /** sha256 of the canonical form of everything above except this field. */
  readonly canonicalHash: string;
};

/**
 * One row of `data/index.json`, so the UI can offer a pool's recorded days
 * without listing the directory. A browser cannot scan the filesystem.
 *
 * Field names follow the session 8 contract rather than the earlier draft of
 * this type (`poolName`/`candleCount`/`oldestCandle`), so the file on disk and
 * the type that describes it cannot drift apart.
 */
export type SnapshotIndexEntry = {
  readonly pool: string;
  readonly name: string;
  readonly dex: string | null;
  /** `YYYY-MM-DD`, UTC. */
  readonly date: string;
  readonly canonicalHash: string;
  readonly candles: number;
  /**
   * Unix seconds, the same unit as `Candle[0]`, so the value is lossless and
   * directly comparable. `null` when the series is empty — never `0`, which
   * would read as 1970-01-01.
   */
  readonly firstTs: number | null;
  readonly lastTs: number | null;
};
