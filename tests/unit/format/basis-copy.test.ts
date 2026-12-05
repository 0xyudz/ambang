import { describe, it, expect } from "vitest";

import {
  BASIS_DISCLOSURE,
  BASIS_HEADING,
  basisCoverageLine,
  basisRangeLine,
  basisVerdict,
} from "../../../core/format/basis-copy.js";
import type { WrapperBasis, WrapperQuote } from "../../../core/types/wrapper-basis.js";

/**
 * The copy is where the product's honesty rules either hold or leak.
 *
 * Four assertions carry the weight here:
 *
 *   1. Every sentence that prints the spread says **"at least"**, because both bounds
 *      (a paged catalogue and a volume floor) shrink the measured gap rather than
 *      growing it.
 *   2. No sentence calls the gap a premium over the share price. Coingecko states that
 *      RWA values reflect the aggregated onchain tokenized market, so there is no share
 *      price in this data to compare against.
 *   3. No sentence suggests an arbitrage. The wrappers are on different chains and
 *      issued by different entities, so the gap is not executable.
 *   4. A missing spread prints a sentence, never `0.0%`.
 */

function quote(overrides: Partial<WrapperQuote> = {}): WrapperQuote {
  return {
    coinId: "micron-technology-ondo-tokenized-stock",
    symbol: "muon",
    name: "Micron Technology (Ondo Tokenized Stock)",
    issuerId: "ondo-tokenized-assets",
    issuerName: "Ondo Tokenized Assets",
    priceUsd: 715.21,
    volumeUsd: 1_680_648,
    mint: null,
    isThisPool: false,
    counted: true,
    ...overrides,
  };
}

// The recorded Micron extremes: Ondo cheapest, Robinhood dearest, Backpack in between.
const CHEAPEST = quote({ coinId: "cheapest", symbol: "muon", priceUsd: 715.21, volumeUsd: 1_665_993 });
const DEAREST = quote({ coinId: "dearest", symbol: "mu", priceUsd: 718.36, volumeUsd: 3_346_292 });
const THIS = quote({
  coinId: "micron-technology-backpack-securities",
  symbol: "mu",
  priceUsd: 716.27,
  volumeUsd: 8_065_956,
  mint: "MUxEsUKSMACyw5fZf68wxf5FLnZVhtU9CwH8uNNGay1",
  isThisPool: true,
});

function reading(overrides: Partial<WrapperBasis> = {}): WrapperBasis {
  return {
    rwaId: "micron-technology",
    rwaName: "Micron Technology",
    rwaAssetType: "stock",
    coinId: "micron-technology-backpack-securities",
    coinSymbol: "mu",
    thisWrapper: THIS,
    // The published spread: $716.27 against $715.21.
    spreadPct: 0.1482,
    cheapest: CHEAPEST,
    dearest: DEAREST,
    quotes: [CHEAPEST, THIS, DEAREST],
    countedCount: 3,
    minLiquidityUsd: 100_000,
    truncated: false,
    unavailable: null,
    ...overrides,
  };
}

describe("basisVerdict", () => {
  it("states the spread as a lower bound", () => {
    const sentence = basisVerdict(reading());

    expect(sentence).toContain("At least");
    expect(sentence).toContain("0.15%");
  });

  it("compares the wrapper against siblings, never against the share price", () => {
    const sentence = basisVerdict(reading());

    expect(sentence).toContain("cheapest wrapper of the same asset");
    expect(sentence).not.toContain("share price");
    expect(sentence).not.toContain("underlying");
  });

  it("keeps the pool as the subject rather than the asset", () => {
    const sentence = basisVerdict(reading());

    expect(sentence).not.toMatch(/this (stock|asset) is (over|under|mispriced)/i);
  });

  it("says the wrapper is the cheapest rather than reporting a zero spread", () => {
    const sentence = basisVerdict(reading({ spreadPct: 0 }));

    expect(sentence).toContain("cheapest");
    expect(sentence).toContain("2 siblings are dearer");
    expect(sentence).not.toContain("0.00%");
    expect(sentence).not.toContain("At least");
  });

  it("uses the singular when only one sibling is dearer", () => {
    const sentence = basisVerdict(reading({ spreadPct: 0, countedCount: 2 }));

    expect(sentence).toContain("1 sibling is dearer");
  });

  it("prints a reason instead of a figure when the spread cannot be stated", () => {
    const sentence = basisVerdict(
      reading({ unavailable: "this-pool-not-counted", spreadPct: null, thisWrapper: null }),
    );

    expect(sentence).toContain("did not trade enough");
    expect(sentence).not.toContain("%");
  });

  it("explains a single-wrapper asset without implying a basis of zero", () => {
    const sentence = basisVerdict(reading({ unavailable: "no-sibling-wrapper", spreadPct: null }));

    expect(sentence).toContain("single wrapper");
    expect(sentence).not.toContain("%");
  });

  it("says a non-tokenized pair has no wrapper market at all", () => {
    const sentence = basisVerdict(reading({ unavailable: "not-a-tokenized-asset", spreadPct: null }));

    expect(sentence).toContain("not a tokenized real-world asset");
    expect(sentence).toContain("basis of zero");
  });

  it("reports too-few-quotes as a statement about the set, not about the asset", () => {
    const sentence = basisVerdict(reading({ unavailable: "too-few-quotes", spreadPct: null }));

    expect(sentence).toContain("no other wrapper");
    expect(sentence).not.toContain("%");
  });

  it("never prints a figure when the spread is null and no reason was attached", () => {
    // A `null` with no reason is a broken reading, and `0.0%` would claim the wrappers
    // agree when nothing was measured.
    const sentence = basisVerdict(reading({ spreadPct: null, unavailable: null }));

    expect(sentence).not.toContain("%");
    expect(sentence).toContain("could not be stated");
  });
});

describe("basisRangeLine", () => {
  it("reports the full dispersion across counted wrappers", () => {
    const sentence = basisRangeLine(reading());

    // $715.21 to $718.36 is 0.44% across the three rows in this fixture.
    expect(sentence).toContain("3 priced wrappers");
    expect(sentence).toContain("0.44%");
    expect(sentence).toContain("$715.21");
    expect(sentence).toContain("$718.36");
  });

  it("says the range is not reported when fewer than two were priced", () => {
    const sentence = basisRangeLine(reading({ cheapest: null, dearest: null, countedCount: 0 }));

    expect(sentence).toContain("not reported");
    expect(sentence).not.toContain("%");
  });
});

describe("basisCoverageLine", () => {
  it("states how many wrappers cleared the floor and how many did not", () => {
    const sentence = basisCoverageLine(reading({ countedCount: 2 }));

    expect(sentence).toContain("2 of 3 wrappers");
    expect(sentence).toContain("$100 K");
    expect(sentence).toContain("the other 1 are listed but not counted");
  });

  it("says every wrapper is counted when none was excluded", () => {
    const sentence = basisCoverageLine(reading());

    expect(sentence).toContain("every wrapper is counted");
  });

  it("explains that a paged catalogue makes the spread a minimum", () => {
    const sentence = basisCoverageLine(reading({ truncated: true }));

    expect(sentence).toContain("page limit");
    expect(sentence).toContain("minimum rather than a measurement");
  });

  it("uses the singular for a single wrapper", () => {
    const sentence = basisCoverageLine(
      reading({ quotes: [THIS], countedCount: 1, cheapest: THIS, dearest: THIS }),
    );

    expect(sentence).toContain("1 of 1 wrapper");
  });
});

describe("the static copy", () => {
  it("asks the one question about the venue", () => {
    expect(BASIS_HEADING).toBe("Is this pool quoting the asset, or one wrapper of it?");
  });

  it("disclaims the share price, the recommendation and the arbitrage", () => {
    // All three are claims a reader would otherwise make from the number, and all three
    // are wrong. The source says RWA values are the aggregated tokenized market; the
    // gap is not executable across chains and issuers; and no wrapper is "the right one".
    expect(BASIS_DISCLOSURE).toContain("not the underlying share");
    expect(BASIS_DISCLOSURE).toContain("not a premium over");
    expect(BASIS_DISCLOSURE).toContain("not executable as an arbitrage");
    expect(BASIS_DISCLOSURE).toContain("Nothing here says which wrapper");
  });
});
