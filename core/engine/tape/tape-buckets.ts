/**
 * Price buckets for a recorded tape.
 *
 * ## Why the width is a fraction of the day's open, not of the data's own range
 *
 * Sizing buckets from the observed `minPrice` would make the resolution depend on
 * whichever row happened to be the cheapest, and a single bad price would then set
 * the width for the whole day. The day's **open** is a published, independent
 * number: it comes from the candle, not from the trades, so the bucket width cannot
 * be distorted by the rows it is measuring.
 *
 * `BUCKET_FRACTION` is a ten-thousandth, a hundred times finer than the narrowest
 * band the product offers (`±1%`), so a band always contains at least ~100 buckets
 * and the wholly-inside rule in `volumeInBand` loses at most 1% of the volume at
 * each edge.
 *
 * ## Why the count is capped
 *
 * The count is `(max - min) / width`. One row whose price is wrong by three orders
 * of magnitude would ask for millions of buckets and exhaust memory inside a
 * recording that is otherwise fine. `MAX_BUCKETS` turns that into a named error
 * instead of an out-of-memory crash, and the error says what it means: a span this
 * wide is a bad price, not a volatile day.
 */

/** The one bucket width a tape is built at, as a fraction of the day's open. */
export const BUCKET_FRACTION = 0.0001;

/**
 * The most buckets one tape may have.
 *
 * A real day at this width is 1,000–3,000 buckets. The cap is two orders of
 * magnitude above that, so it only fires on a genuinely broken price.
 */
export const MAX_BUCKETS = 200_000;

/** One trade that survived orientation, the day filter and the volume checks. */
export type PricedTrade = {
  readonly price: number;
  readonly volumeUsd: number;
  readonly timestamp: string;
};

export type TapeBuckets = {
  readonly minPrice: number;
  readonly bucketPrice: number;
  readonly volumes: readonly number[];
  /** USD volume summed into the buckets. */
  readonly volume: number;
};

/**
 * Volume by price bucket, indexed from `minPrice`.
 *
 * `volumes[i]` holds the volume that traded at prices in
 * `[minPrice + i * bucketPrice, minPrice + (i + 1) * bucketPrice)`.
 *
 * The final bucket absorbs the maximum price by clamping the index. Without that,
 * `maxPrice` sits exactly on the upper edge of the last bucket and floating-point
 * division can round the index to `length`, writing outside the array.
 */
export function bucketise(trades: readonly PricedTrade[], anchor: number): TapeBuckets {
  assertBuildable(trades, anchor);

  const bounds = span(trades);
  const bucketPrice = anchor * BUCKET_FRACTION;
  const count = Math.floor((bounds.maxPrice - bounds.minPrice) / bucketPrice) + 1;
  assertBucketCount(count, bounds);

  const volumes = new Array<number>(count).fill(0);
  let volume = 0;
  for (const trade of trades) {
    const index = Math.min(count - 1, Math.floor((trade.price - bounds.minPrice) / bucketPrice));
    volumes[index] = (volumes[index] ?? 0) + trade.volumeUsd;
    volume += trade.volumeUsd;
  }

  return { minPrice: bounds.minPrice, bucketPrice, volumes, volume };
}

function assertBuildable(trades: readonly PricedTrade[], anchor: number): void {
  if (trades.length === 0) {
    throw new RangeError("bucketise: no priced trades, so there is no range to bucket.");
  }
  if (!Number.isFinite(anchor) || anchor <= 0) {
    throw new RangeError(`bucketise: the anchor price must be positive, got ${String(anchor)}.`);
  }
}

function assertBucketCount(count: number, bounds: PriceSpan): void {
  if (count > MAX_BUCKETS) {
    throw new RangeError(
      `bucketise: ${count} buckets would exceed the ${MAX_BUCKETS} limit across a ` +
        `${bounds.minPrice}..${bounds.maxPrice} span. That is one price wrong by orders of ` +
        "magnitude, not a volatile day, so the tape is refused rather than written.",
    );
  }
}

type PriceSpan = { readonly minPrice: number; readonly maxPrice: number };

function span(trades: readonly PricedTrade[]): PriceSpan {
  let minPrice = Number.POSITIVE_INFINITY;
  let maxPrice = Number.NEGATIVE_INFINITY;

  for (const { price } of trades) {
    if (price < minPrice) minPrice = price;
    if (price > maxPrice) maxPrice = price;
  }

  return { minPrice, maxPrice };
}
