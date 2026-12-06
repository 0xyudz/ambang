import { describe, expect, it } from "vitest";

import {
  BUCKET_FRACTION,
  MAX_BUCKETS,
  bucketise,
} from "../../../../core/engine/tape/tape-buckets.js";
import type { PricedTrade } from "../../../../core/engine/tape/tape-buckets.js";

/**
 * Volume by price bucket.
 *
 * ## Why the anchor is the day's open and not the data's own range
 *
 * Sizing buckets from the observed `minPrice` would make the resolution depend on
 * whichever row happened to be cheapest, so one bad price would set the width for
 * the whole day. The open is published by the candle, independent of the rows being
 * measured, and `BUCKET_FRACTION` is a ten-thousandth of it — a hundred times finer
 * than the narrowest band the product offers.
 *
 * ## Why the count is capped
 *
 * `MAX_BUCKETS` is what turns "one price is wrong by three orders of magnitude" into
 * a named error instead of an out-of-memory crash inside a recording that is
 * otherwise fine.
 */

const ANCHOR = 100;

function trade(price: number, volumeUsd = 1): PricedTrade {
  return { price, volumeUsd, timestamp: "2026-12-03T12:00:00Z" };
}

/** The width a bucket has when the anchor is 100. */
const WIDTH = ANCHOR * BUCKET_FRACTION;

describe("bucketise", () => {
  it("sizes a bucket at a ten-thousandth of the anchor", () => {
    expect(WIDTH).toBeCloseTo(0.01, 12);
    expect(bucketise([trade(100)], ANCHOR).bucketPrice).toBeCloseTo(WIDTH, 12);
  });

  it("places every trade in the bucket its price falls into", () => {
    // Prices 100.000, 100.005 and 100.015 with 0.01-wide buckets starting at 100:
    // the first two share a bucket, the third is in the next one.
    const buckets = bucketise([trade(100, 5), trade(100.005, 7), trade(100.015, 11)], ANCHOR);

    expect(buckets.minPrice).toBe(100);
    expect(buckets.volumes).toEqual([12, 11]);
  });

  it("sums the volume it bucketed, so the two can be checked against each other", () => {
    const buckets = bucketise([trade(100, 5), trade(101, 7), trade(102, 11)], ANCHOR);

    expect(buckets.volume).toBe(23);
    expect(buckets.volumes.reduce((total, value) => total + value, 0)).toBe(23);
  });

  it("keeps the maximum price inside the last bucket rather than off the end", () => {
    // The maximum sits exactly on the upper edge of the final bucket, and floating
    // point division can round that index to `length`, which would write outside the
    // array. The clamp is what prevents it.
    const buckets = bucketise([trade(90), trade(110)], ANCHOR);

    expect(buckets.volumes).toHaveLength(Math.floor((110 - 90) / WIDTH) + 1);
    expect(buckets.volumes.at(-1)).toBe(1);
    expect(buckets.volumes.every((value) => Number.isFinite(value))).toBe(true);
  });

  it("indexes from the cheapest price, so the first bucket is never empty by construction", () => {
    const buckets = bucketise([trade(70), trade(71), trade(72)], ANCHOR);

    expect(buckets.minPrice).toBe(70);
    expect(buckets.volumes[0]).toBe(1);
  });

  it("refuses an empty trade list instead of writing a tape of zeros", () => {
    expect(() => bucketise([], ANCHOR)).toThrow(/no priced trades/);
  });

  it("refuses a non-positive anchor, which would make every bucket zero wide", () => {
    expect(() => bucketise([trade(100)], 0)).toThrow(/anchor/);
    expect(() => bucketise([trade(100)], -1)).toThrow(/anchor/);
    expect(() => bucketise([trade(100)], Number.NaN)).toThrow(/anchor/);
  });

  it("refuses a span so wide it can only come from a broken price", () => {
    // A $1 trade in a $70 series asks for millions of buckets. That is a bad row, not
    // a volatile day, and allocating for it would exhaust memory.
    const span = MAX_BUCKETS * WIDTH * 2;

    expect(() => bucketise([trade(ANCHOR), trade(ANCHOR + span)], ANCHOR)).toThrow(/MAX_BUCKETS|exceed/);
  });

  it("accepts a span just under the cap, so the cap is not off by a factor", () => {
    // A real day is 1,000-3,000 buckets; this checks the boundary is where the
    // constant says it is rather than a round number that merely looks plausible.
    const span = (MAX_BUCKETS - 2) * WIDTH;
    const buckets = bucketise([trade(ANCHOR), trade(ANCHOR + span)], ANCHOR);

    expect(buckets.volumes.length).toBeLessThanOrEqual(MAX_BUCKETS);
    expect(buckets.volumes.length).toBeGreaterThan(1);
  });

  it("is deterministic: the same trades in the same order give the same buckets", () => {
    // The recorder's output has to be reproducible, because the file is evidence.
    const trades = [trade(100, 3), trade(100.5, 4), trade(99, 5)];

    expect(bucketise(trades, ANCHOR)).toEqual(bucketise(trades, ANCHOR));
  });
});
