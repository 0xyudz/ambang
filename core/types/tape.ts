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
 */
import type { Candle } from "./candle.js";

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
  /** ISO8601 of the newest trade in the prefix, or `null` when there were none. */
  readonly firstTs: string | null;
  /** ISO8601 of the oldest trade in the prefix, or `null` when there were none. */
  readonly lastTs: string | null;
};

/**
 * A recorded day of trades for one pool.
 *
 * `trades` counts every row received, including anomalous ones, because the
 * difference between `trades` and the number in the histogram is itself
 * information: it says the tape was filtered rather than empty.
 */
export type Tape = {
  readonly schemaVersion: 1;
  readonly network: string;
  readonly pool: string;
  /** `YYYY-MM-DD`, the UTC day this tape covers. */
  readonly date: string;
  readonly fetchedAt: string;
  /** `false` means this is a prefix and every derived figure is a lower bound. */
  readonly complete: boolean;
  /** Pages fetched. One page is 300 trades. */
  readonly pages: number;
  readonly trades: number;
  /** Trades the API flagged as unusable. Excluded from the histogram. */
  readonly anomalous: number;
  readonly span: TapeSpan;
  readonly candle: TapeCandle;
  readonly histogram: TapeHistogram;
};

/** The candle type is re-exported so a reader can type a series without a second import. */
export type { Candle };
