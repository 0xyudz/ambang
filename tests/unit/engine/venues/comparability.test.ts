import { describe, expect, it } from "vitest";

import {
  ENTRY_PRICE_TOLERANCE_OF_WIDTH,
  comparability,
  pairComparability,
  parsePair,
  samePair,
} from "../../../../core/engine/venues/comparability.js";

/**
 * Whether two snapshots describe the same position.
 *
 * ## The failure this prevents
 *
 * The catalogue holds three pools and two different pairs: Orca and Raydium both
 * trade SOL/USDC, PancakeSwap trades USDT/USDC. Running the same size and width on
 * all three and printing the figures side by side would compare `$95.59` against
 * `$0.9948` and call the difference a venue effect. The numbers would look ordinary
 * and mean nothing, which is the worst failure mode this product has.
 *
 * The measured entry prices below are the real ones from the committed
 * 2026-12-04 snapshots.
 */

const ORCA_ENTRY = 95.59258789216156;
const RAYDIUM_ENTRY = 95.58802244962125;

describe("parsePair", () => {
  it("reads Coingecko's label into its two symbols", () => {
    expect(parsePair("SOL / USDC")).toEqual({ base: "SOL", quote: "USDC" });
  });

  it("normalises spacing and case, because the label is not a wire format", () => {
    expect(parsePair("sol/usdc")).toEqual({ base: "SOL", quote: "USDC" });
    expect(parsePair("  SOL  /  USDC  ")).toEqual({ base: "SOL", quote: "USDC" });
  });

  it("refuses a label with no separator rather than guessing a split", () => {
    // `"Staked SOL"` is not a pair, and `"SOL-USDC"` is plausible but unverified.
    // Inventing a split for either would let a comparison proceed on a label
    // nobody checked.
    expect(parsePair("Staked SOL")).toBeNull();
    expect(parsePair("SOL-USDC")).toBeNull();
  });

  it("refuses a label with an empty side", () => {
    expect(parsePair("SOL / ")).toBeNull();
    expect(parsePair(" / USDC")).toBeNull();
    expect(parsePair("SOL / USDC / EXTRA")).toBeNull();
  });
});

describe("samePair", () => {
  it("matches two pools trading the same market", () => {
    expect(samePair(parsePair("SOL / USDC")!, parsePair("SOL / USDC")!)).toBe(true);
  });

  it("treats an inverted pair as a different market, not the same one", () => {
    // `USDC/SOL` is the same market with the price inverted. Comparing the two
    // without inverting one series would compare 95.59 against 0.0105 and call it
    // a venue difference.
    expect(samePair(parsePair("SOL / USDC")!, parsePair("USDC / SOL")!)).toBe(false);
  });
});

describe("pairComparability", () => {
  it("refuses an unreadable label on either side", () => {
    expect(pairComparability(null, parsePair("SOL / USDC"))).toBe("pair-unreadable");
    expect(pairComparability(parsePair("SOL / USDC"), null)).toBe("pair-unreadable");
  });

  it("refuses a different market", () => {
    expect(pairComparability(parsePair("SOL / USDC"), parsePair("USDT / USDC"))).toBe("pair-differs");
  });

  it("accepts the same market", () => {
    expect(pairComparability(parsePair("SOL / USDC"), parsePair("SOL / USDC"))).toBeNull();
  });
});

describe("comparability", () => {
  const base = {
    referencePair: parsePair("SOL / USDC"),
    candidatePair: parsePair("SOL / USDC"),
    referenceEntryPrice: ORCA_ENTRY,
    candidateEntryPrice: RAYDIUM_ENTRY,
    widthPct: 10,
  };

  it("accepts the measured Orca/Raydium pair at every width", () => {
    // Their entries differ by 0.0048%, which is 0.048% of a ±10% half-width.
    for (const widthPct of [1, 5, 10, 30, 99]) {
      expect(comparability({ ...base, widthPct })).toBeNull();
    }
  });

  it("refuses an entry price that differs by more than the tolerance", () => {
    // At ±10% the allowance is a tenth of the half-width — 1% of the entry price.
    // 1.5% apart is past it.
    const shifted = { ...base, candidateEntryPrice: ORCA_ENTRY * 1.015 };

    expect(comparability(shifted)).toBe("entry-price-disagrees");
  });

  it("scales the tolerance with the width, so a wide range is not over-refused", () => {
    // The same 1.5% entry difference is immaterial on a ±30% range and decisive
    // on a ±1% one. A fixed percentage would get one of the two wrong.
    const shifted = { ...base, candidateEntryPrice: ORCA_ENTRY * 1.015 };

    expect(comparability({ ...shifted, widthPct: 1 })).toBe("entry-price-disagrees");
    expect(comparability({ ...shifted, widthPct: 30 })).toBeNull();
  });

  it("uses a tenth of the half-width as the allowance", () => {
    // Pinned as a number so the tolerance cannot drift silently: at ±10% and an
    // entry of 100 the allowance is 1.00.
    const justInside = { ...base, referenceEntryPrice: 100, candidateEntryPrice: 100.99, widthPct: 10 };
    const justOutside = { ...base, referenceEntryPrice: 100, candidateEntryPrice: 101.01, widthPct: 10 };

    expect(ENTRY_PRICE_TOLERANCE_OF_WIDTH).toBe(0.1);
    expect(comparability(justInside)).toBeNull();
    expect(comparability(justOutside)).toBe("entry-price-disagrees");
  });

  it("reports the pair before the price, because a different market has no price to compare", () => {
    const differentMarket = {
      ...base,
      candidatePair: parsePair("USDT / USDC"),
      candidateEntryPrice: 0.9948,
    };

    expect(comparability(differentMarket)).toBe("pair-differs");
  });
});
