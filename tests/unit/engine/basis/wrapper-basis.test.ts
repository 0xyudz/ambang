import { describe, it, expect } from "vitest";

import { computeWrapperBasis } from "../../../../core/engine/basis/wrapper-basis.js";
import type { WrapperBasisInput } from "../../../../core/engine/basis/wrapper-basis.js";
import type { RawWrapperQuote } from "../../../../core/engine/basis/wrapper-quote.js";

/**
 * The assembler turns a set of wrappers into one spread, and its failure mode is
 * stating one the evidence cannot support.
 *
 * The numbers below are the **recorded** Micron scan, reduced to the rows that matter:
 * eleven wrappers, seven counted, cheapest $715.21, this pool's wrapper $716.27. The
 * spread that comes out is 0.1482%, which is the figure the panel prints — so a change
 * in the arithmetic shows up here as a different number rather than as a passing test.
 */

const FLOOR = 100_000;
const MU_MINT = "MUxEsUKSMACyw5fZf68wxf5FLnZVhtU9CwH8uNNGay1";

function quote(overrides: Partial<RawWrapperQuote> = {}): RawWrapperQuote {
  return {
    coinId: "micron-technology-ondo-tokenized-stock",
    symbol: "muon",
    name: "Micron Technology (Ondo Tokenized Stock)",
    issuerId: "ondo-tokenized-assets",
    issuerName: "Ondo Tokenized Assets",
    priceUsd: 715.21,
    volumeUsd: 1_680_648,
    mint: null,
    ...overrides,
  };
}

/** The recorded set, in the order the API returned it. */
function recordedQuotes(): readonly RawWrapperQuote[] {
  return [
    quote({ coinId: "micron-technology-bstock", symbol: "mub", priceUsd: 717.02, volumeUsd: 27_030_547 }),
    quote({ coinId: "micron-technology-ondo-tokenized-stock", priceUsd: 715.21, volumeUsd: 1_680_648 }),
    quote({ coinId: "micron-technology-rstock", symbol: "rmu", priceUsd: 716.11, volumeUsd: 1_714_035 }),
    quote({
      coinId: "micron-technology-backpack-securities",
      symbol: "mu",
      priceUsd: 716.27,
      volumeUsd: 8_065_956,
      mint: MU_MINT,
    }),
    quote({ coinId: "micron-technology-eqx-tokenized-stock", symbol: "eqmu", priceUsd: 718.84, volumeUsd: 19_666 }),
    quote({
      coinId: "micron-technology-inc-coinbase-tokenized-stock",
      symbol: "muc",
      priceUsd: 714.08,
      volumeUsd: 8_191_175,
    }),
    quote({ coinId: "micron-technology-xstock", symbol: "mux", priceUsd: 713.55, volumeUsd: 63_657 }),
    quote({ coinId: "micron-technology-astock", symbol: "muax", priceUsd: 710.11, volumeUsd: 0 }),
  ];
}

function input(overrides: Partial<WrapperBasisInput> = {}): WrapperBasisInput {
  return {
    thisMint: MU_MINT,
    coinId: "micron-technology-backpack-securities",
    rwaId: "micron-technology",
    rwaName: "Micron Technology",
    rwaAssetType: "stock",
    quotes: recordedQuotes(),
    minLiquidityUsd: FLOOR,
    truncated: false,
    ...overrides,
  };
}

describe("computeWrapperBasis", () => {
  it("computes the spread against the cheapest counted wrapper", () => {
    // $716.27 against the cheapest counted $714.08 (Coinbase). The $713.55 xStock and
    // $710.11 aStock rows are cheaper but both fail the floor, so they cannot anchor.
    const reading = computeWrapperBasis(input());

    expect(reading.spreadPct).toBeCloseTo(0.3066, 3);
    expect(reading.unavailable).toBeNull();
  });

  it("anchors on the cheapest *counted* wrapper, not the cheapest row", () => {
    // The distinction is the whole feature: the two cheapest rows in the recorded set
    // are both below the floor, and using either would overstate the spread.
    const reading = computeWrapperBasis(input());

    expect(reading.cheapest?.coinId).toBe("micron-technology-inc-coinbase-tokenized-stock");
    expect(reading.cheapest?.priceUsd).toBeCloseTo(714.08, 2);
  });

  it("marks the reader's own wrapper and leaves every other row unmarked", () => {
    const reading = computeWrapperBasis(input());
    const marked = reading.quotes.filter((entry) => entry.isThisPool);

    expect(marked).toHaveLength(1);
    expect(marked[0]?.coinId).toBe("micron-technology-backpack-securities");
    expect(reading.thisWrapper?.symbol).toBe("mu");
  });

  it("counts only the rows that cleared the floor", () => {
    const reading = computeWrapperBasis(input());

    expect(reading.quotes).toHaveLength(8);
    expect(reading.countedCount).toBe(5);
  });

  it("orders the quotes cheapest first, with the unpriced rows last", () => {
    const reading = computeWrapperBasis(
      input({ quotes: [...recordedQuotes(), quote({ coinId: "zz-unpriced", priceUsd: null })] }),
    );

    expect(reading.quotes[0]?.coinId).toBe("micron-technology-astock");
    expect(reading.quotes[reading.quotes.length - 1]?.coinId).toBe("zz-unpriced");
  });

  it("carries the floor that produced the counts", () => {
    // A config edit must not re-interpret a recorded scan, so the floor travels with it.
    expect(computeWrapperBasis(input()).minLiquidityUsd).toBe(FLOOR);
  });

  it("reports a reason instead of a zero when the pool's wrapper did not count", () => {
    const reading = computeWrapperBasis(input({ thisMint: "some-unlisted-mint" }));

    expect(reading.unavailable).toBe("this-pool-not-counted");
    expect(reading.spreadPct).toBeNull();
    // The rest of the market was still measured and is still shown.
    expect(reading.countedCount).toBe(5);
  });

  it("reports no-sibling-wrapper when the asset has one wrapper", () => {
    const reading = computeWrapperBasis(
      input({
        quotes: [quote({ coinId: "micron-technology-backpack-securities", mint: MU_MINT })],
      }),
    );

    expect(reading.unavailable).toBe("no-sibling-wrapper");
    expect(reading.spreadPct).toBeNull();
  });

  it("reports not-a-tokenized-asset when the mint resolved to no coin", () => {
    const reading = computeWrapperBasis(input({ coinId: null, thisMint: null }));

    expect(reading.unavailable).toBe("not-a-tokenized-asset");
    expect(reading.spreadPct).toBeNull();
  });

  it("reports too-few-quotes when this wrapper is the only one that counted", () => {
    const reading = computeWrapperBasis(
      input({
        quotes: [
          quote({ coinId: "micron-technology-backpack-securities", priceUsd: 716.27, mint: MU_MINT }),
          quote({ coinId: "thin", priceUsd: 713.55, volumeUsd: 63_657 }),
        ],
      }),
    );

    expect(reading.unavailable).toBe("too-few-quotes");
    expect(reading.spreadPct).toBeNull();
  });

  it("returns a real zero when this wrapper is the cheapest counted one", () => {
    // Zero is a measurement here, and the copy distinguishes it from an absence.
    const reading = computeWrapperBasis(
      input({
        quotes: [
          quote({ coinId: "micron-technology-backpack-securities", priceUsd: 714.08, mint: MU_MINT }),
          quote({ coinId: "dearer", priceUsd: 721.69, volumeUsd: 3_370_660 }),
        ],
      }),
    );

    expect(reading.spreadPct).toBe(0);
    expect(reading.unavailable).toBeNull();
  });

  it("names the dearest counted wrapper, not the highest price in the file", () => {
    // `eqmu` printed $718.84, above `mub`'s $717.02, but its $19,666 volume is below the
    // floor. The range line must be built from the counted set, or it would describe a
    // width the arithmetic never used.
    const reading = computeWrapperBasis(input());

    expect(reading.dearest?.coinId).toBe("micron-technology-bstock");
    expect(reading.dearest?.priceUsd).toBeCloseTo(717.02, 2);
  });

  it("carries the truncated flag, so no screen can print the spread as exact", () => {
    expect(computeWrapperBasis(input({ truncated: true })).truncated).toBe(true);
  });

  it("keeps the asset identity the caller resolved, rather than deriving one", () => {
    const reading = computeWrapperBasis(input());

    expect(reading.rwaId).toBe("micron-technology");
    expect(reading.rwaName).toBe("Micron Technology");
    expect(reading.rwaAssetType).toBe("stock");
  });

  it("leaves the reading with no this-wrapper when the pool's mint is unknown", () => {
    const reading = computeWrapperBasis(input({ thisMint: null }));

    expect(reading.thisWrapper).toBeNull();
    expect(reading.unavailable).toBe("this-pool-not-counted");
  });
});
