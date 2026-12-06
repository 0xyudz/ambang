/**
 * One day of a pool's trade tape, aggregated by price.
 *
 * ## Why this is not a list of trades
 *
 * A single Orca day is roughly 120,000 trades, and the API serves them 300 at a
 * time, so the raw tape is both too large to commit and more detail than any
 * question the product asks. The question is always *"how much volume traded
 * inside this band?"*, and a price histogram answers it for every band at once.
 *
 * The bucket width is a ten-thousandth of the day's opening price, which is a
 * hundred times finer than the narrowest range the product offers (`±1%`), so
 * the aggregation is lossless for every band that can be asked about.
 *
 * ## Why `complete` exists
 *
 * The endpoint pages and the per-run quota is finite, so a tape can be a
 * **prefix**. A prefix is still useful — it proves volume traded in a band the
 * close says was empty — but every figure derived from it is a lower bound. The
 * flag travels with the data so no reader has to guess whether to say "at least".
 *
 * ## Why schema version 2
 *
 * Version 1 recorded a histogram built from `price_from_in_usd` on every row,
 * which on a two-token pool put the quote token's price into half the buckets.
 * Its `anomalous: 0` was also a fact about the request — `include_anomalous` was
 * never sent, so the filter could not fire. Version 2 carries the evidence that
 * both are fixed:
 *
 *   - `orientation` proves both trade directions were priced, not one;
 *   - `exclusions` names every row that did not contribute and why.
 *
 * A version-1 file is refused rather than read, because its histogram is not a
 * series of one asset and no reader could tell that from the file alone.
 */
import type { Candle } from "./candle.js";
import type { TapeExclusions } from "../engine/tape/tape-classify.js";
import type { OrientationTally } from "../engine/tape/price-orientation.js";

/**
 * Volume by price bucket, plus the two numbers that say how much to trust it.
 *
 * `volumes[i]` is the USD volume that traded at prices in
 * `[minPrice + i * bucketPrice, minPrice + (i + 1) * bucketPrice)`.
 */
export type TapeHistogram = {
  /** The day's opening price, which the buckets were sized against. */
  readonly anchor: number;
  readonly minPrice: number;
  readonly bucketPrice: number;
  readonly volumes: readonly number[];
};

/** The day's candle, carried so the tape can be compared to what the model saw. */
export type TapeCandle = {
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  readonly volumeUsd: number;
};

export type TapeSpan = {
  /** ISO8601 of the newest **priced** trade, or `null` when there were none. */
  readonly firstTs: string | null;
  /** ISO8601 of the oldest **priced** trade, or `null` when there were none. */
  readonly lastTs: string | null;
};

/**
 * A recorded day of trades for one pool.
 *
 * `trades` counts every row received, including the ones excluded, because the
 * difference between it and the sum of `exclusions` is itself information: it says
 * the tape was filtered rather than empty, and by how much.
 */
export type Tape = {
  readonly schemaVersion: 2;
  readonly network: string;
  readonly pool: string;
  /** `YYYY-MM-DD`, the UTC day this tape covers. */
  readonly date: string;
  readonly fetchedAt: string;
  /** `false` means this is a prefix and every derived figure is a lower bound. */
  readonly complete: boolean;
  /** Pages fetched. One page is 300 trades. */
  readonly pages: number;
  /** Rows received. Excluded rows are counted in `exclusions`, not subtracted here. */
  readonly trades: number;
  /** Every row that did not contribute a priced trade, by reason. */
  readonly exclusions: TapeExclusions;
  /** Priced trades by the side their price came from. Both sides must be non-zero. */
  readonly orientation: OrientationTally;
  readonly span: TapeSpan;
  readonly candle: TapeCandle;
  readonly histogram: TapeHistogram;
};

/** The candle type is re-exported so a reader can type a series without a second import. */
export type { Candle };
