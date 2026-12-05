import { describe, it, expect } from "vitest";

import {
  basisUnavailable,
  isCounted,
  sortQuotes,
  spreadPctOf,
} from "../../../../core/engine/basis/wrapper-quote.js";
import type { RawWrapperQuote } from "../../../../core/engine/basis/wrapper-quote.js";

/**
 * The counting rule is where the feature can quietly become wrong.
 *
 * Three assertions carry the weight. A wrapper with no price is **not** counted, because
 * treating a missing price as `0` would make it the cheapest by an enormous margin. A
 * wrapper with zero volume is **not** counted, because a price nobody traded is a stale
 * mark rather than a quote. And a spread of exactly `0` **is** a measurement — the pool's
 * wrapper really is the cheapest — which is why it must not be confused with the `null`
 * that means "could not be stated".
 *
 * The measured data behind these cases: four wrappers across the three committed scans
 * published a price with `vol=$0`, and the floor that removes them also removes six rows
 * between `$24` and `$63,633`.
 */

const FLOOR = 100_000;

function quote(overrides: Partial<RawWrapperQuote> = {}): RawWrapperQuote {
  return {
    coinId: "micron-technology-backpack-securities",
    symbol: "mu",
    name: "Micron Technology (Backpack Securities)",
    issuerId: "backpack-securities-ecosystem",
    issuerName: "Backpack Securities",
    // The recorded Backpack price and volume for Micron.
    priceUsd: 716.27,
    volumeUsd: 8_065_956,
    mint: "MUxEsUKSMACyw5fZf68wxf5FLnZVhtU9CwH8uNNGay1",
    ...overrides,
  };
}

describe("isCounted", () => {
  it("counts a wrapper with a price and enough volume", () => {
    expect(isCounted(quote(), FLOOR)).toBe(true);
  });

  it("excludes a wrapper whose volume is exactly at the floor", () => {
    // The rule is `>=`, so the boundary row counts. Pinned because an off-by-one here
    // would silently drop one wrapper from every published spread.
    expect(isCounted(quote({ volumeUsd: FLOOR }), FLOOR)).toBe(true);
  });

  it("excludes a wrapper that traded less than the floor", () => {
    // The recorded xStock volume for Micron, which is the largest below-floor row.
    expect(isCounted(quote({ volumeUsd: 63_633 }), FLOOR)).toBe(false);
  });

  it("excludes a wrapper with zero volume even though it carries a price", () => {
    // `micron-technology-astock` published $710.10 with vol=$0. That is the last value
    // someone left behind, not a market.
    expect(isCounted(quote({ priceUsd: 710.1, volumeUsd: 0 }), FLOOR)).toBe(false);
  });

  it("excludes a wrapper the API published no price for", () => {
    expect(isCounted(quote({ priceUsd: null }), FLOOR)).toBe(false);
  });

  it("excludes a wrapper the API published no volume for", () => {
    expect(isCounted(quote({ volumeUsd: null }), FLOOR)).toBe(false);
  });

  it("excludes a zero or negative price rather than treating it as free", () => {
    expect(isCounted(quote({ priceUsd: 0 }), FLOOR)).toBe(false);
    expect(isCounted(quote({ priceUsd: -1 }), FLOOR)).toBe(false);
  });

  it("excludes a non-finite price, which cannot be a market price", () => {
    expect(isCounted(quote({ priceUsd: Number.NaN }), FLOOR)).toBe(false);
  });
});

describe("sortQuotes", () => {
  it("orders cheapest first", () => {
    // Three recorded Micron prices, out of order.
    const sorted = sortQuotes([
      quote({ coinId: "b", priceUsd: 717.93 }),
      quote({ coinId: "a", priceUsd: 715.21 }),
      quote({ coinId: "c", priceUsd: 718.36 }),
    ]);

    expect(sorted.map((entry) => entry.coinId)).toEqual(["a", "b", "c"]);
  });

  it("puts unpriced wrappers last rather than first", () => {
    // Sorting them to the top by pretending their price is zero would put the least
    // informative rows where the reader looks first.
    const sorted = sortQuotes([
      quote({ coinId: "unpriced", priceUsd: null }),
      quote({ coinId: "priced", priceUsd: 716.27 }),
    ]);

    expect(sorted.map((entry) => entry.coinId)).toEqual(["priced", "unpriced"]);
  });

  it("breaks a tie between two unpriced wrappers by coin id", () => {
    const sorted = sortQuotes([
      quote({ coinId: "zeta", priceUsd: null }),
      quote({ coinId: "alpha", priceUsd: null }),
    ]);

    expect(sorted.map((entry) => entry.coinId)).toEqual(["alpha", "zeta"]);
  });

  it("does not mutate the input array", () => {
    const input = [quote({ coinId: "b", priceUsd: 2 }), quote({ coinId: "a", priceUsd: 1 })];
    sortQuotes(input);

    expect(input.map((entry) => entry.coinId)).toEqual(["b", "a"]);
  });
});

describe("spreadPctOf", () => {
  it("expresses this wrapper as a percentage above the cheapest", () => {
    // The recorded SK Hynix pair: $131.89 against $130.53.
    expect(spreadPctOf(131.89, 130.53)).toBeCloseTo(1.0419, 3);
  });

  it("returns zero when this wrapper is the cheapest, because that is a measurement", () => {
    expect(spreadPctOf(715.21, 715.21)).toBe(0);
  });

  it("returns null when either price is missing, never zero", () => {
    expect(spreadPctOf(null, 715.21)).toBeNull();
    expect(spreadPctOf(716.27, null)).toBeNull();
  });

  it("returns null when the denominator is not positive", () => {
    expect(spreadPctOf(716.27, 0)).toBeNull();
  });
});

describe("basisUnavailable", () => {
  it("says nothing when a spread can be stated", () => {
    expect(
      basisUnavailable({ hasCoin: true, quoteCount: 11, thisCounted: true, countedCount: 7 }),
    ).toBeNull();
  });

  it("reports not-a-tokenized-asset first, because nothing downstream exists", () => {
    expect(
      basisUnavailable({ hasCoin: false, quoteCount: 0, thisCounted: false, countedCount: 0 }),
    ).toBe("not-a-tokenized-asset");
  });

  it("reports no-sibling-wrapper for a lone wrapper", () => {
    expect(
      basisUnavailable({ hasCoin: true, quoteCount: 1, thisCounted: true, countedCount: 1 }),
    ).toBe("no-sibling-wrapper");
  });

  it("reports this-pool-not-counted when the reader's own wrapper failed the floor", () => {
    expect(
      basisUnavailable({ hasCoin: true, quoteCount: 11, thisCounted: false, countedCount: 7 }),
    ).toBe("this-pool-not-counted");
  });

  it("outranks too-few-quotes, because the failed row is the finding", () => {
    // When the reader's own wrapper is the one that did not count, "too few quotes"
    // would hide the row that explains why.
    expect(
      basisUnavailable({ hasCoin: true, quoteCount: 11, thisCounted: false, countedCount: 0 }),
    ).toBe("this-pool-not-counted");
  });

  it("reports too-few-quotes when this wrapper counted but no sibling did", () => {
    expect(
      basisUnavailable({ hasCoin: true, quoteCount: 11, thisCounted: true, countedCount: 1 }),
    ).toBe("too-few-quotes");
  });
});
