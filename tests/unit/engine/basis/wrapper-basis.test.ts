import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { computeWrapperBasis } from "../../../../core/engine/basis/wrapper-basis.js";
import type { WrapperBasisInput } from "../../../../core/engine/basis/wrapper-basis.js";
import type { RawWrapperQuote } from "../../../../core/engine/basis/wrapper-quote.js";
import type { WrapperBasisScan } from "../../../../core/types/wrapper-basis.js";

/**
 * The assembler turns a set of wrappers into one spread, and its failure mode is
 * stating one the evidence cannot support.
 *
 * **The fixture is the committed scan, not a hand-written one.** `data/basis/` holds the
 * recorded Micron response, so every assertion below runs against the eleven wrappers the
 * API actually returned rather than against numbers chosen to make a test pass. A
 * fabricated fixture here would let the arithmetic drift while the suite stayed green —
 * exactly the failure this file exists to catch.
 */

const FLOOR = 100_000;
const MU_MINT = "MUxEsUKSMACyw5fZf68wxf5FLnZVhtU9CwH8uNNGay1";

function scan(rwaId = "micron-technology"): WrapperBasisScan {
  const url = new URL(`../../../../data/basis/${rwaId}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as WrapperBasisScan;
}

/** The recorded quotes, with the `mint` field the scan stores. */
function recordedQuotes(rwaId = "micron-technology"): readonly RawWrapperQuote[] {
  return scan(rwaId).quotes;
}

function input(overrides: Partial<WrapperBasisInput> = {}): WrapperBasisInput {
  const recorded = scan();
  return {
    thisMint: MU_MINT,
    coinId: "micron-technology-backpack-securities",
    rwaId: recorded.rwaId,
    rwaName: recorded.rwaName,
    rwaAssetType: recorded.rwaAssetType,
    quotes: recorded.quotes,
    minLiquidityUsd: recorded.minLiquidityUsd,
    truncated: recorded.truncated,
    ...overrides,
  };
}

/** A synthetic row, for the states the recorded scan cannot produce. */
function quote(overrides: Partial<RawWrapperQuote> = {}): RawWrapperQuote {
  return {
    coinId: "synthetic-wrapper",
    symbol: "syn",
    name: "Synthetic Wrapper",
    issuerId: "synthetic-issuer",
    issuerName: "Synthetic Issuer",
    priceUsd: 100,
    volumeUsd: 1_000_000,
    mint: null,
    ...overrides,
  };
}

describe("computeWrapperBasis against the recorded Micron scan", () => {
  it("computes the published spread against the cheapest counted wrapper", () => {
    // $716.27 (Backpack) against the cheapest counted $715.21 (Ondo). The $713.71 xStock
    // and $710.10 aStock rows are cheaper but both fail the floor, so they cannot anchor.
    const reading = computeWrapperBasis(input());

    expect(reading.spreadPct).toBeCloseTo(0.1482, 4);
    expect(reading.unavailable).toBeNull();
  });

  it("anchors on the cheapest *counted* wrapper, not the cheapest row", () => {
    // The distinction is the whole feature: the cheapest rows in the recorded set sit
    // below the floor, and using either would overstate the spread.
    const reading = computeWrapperBasis(input());

    expect(reading.cheapest?.symbol).toBe("muon");
    expect(reading.cheapest?.priceUsd).toBeCloseTo(715.21, 2);
  });

  it("marks the reader's own wrapper and leaves every other row unmarked", () => {
    const reading = computeWrapperBasis(input());
    const marked = reading.quotes.filter((entry) => entry.isThisPool);

    expect(marked).toHaveLength(1);
    expect(marked[0]?.coinId).toBe("micron-technology-backpack-securities");
    expect(reading.thisWrapper?.symbol).toBe("mu");
  });

  it("counts only the rows that cleared the floor", () => {
    // Eleven wrappers recorded, seven above $100,000 of 24-hour volume with a price.
    const reading = computeWrapperBasis(input());

    expect(reading.quotes).toHaveLength(11);
    expect(reading.countedCount).toBe(7);
  });

  it("orders the quotes cheapest first, with the unpriced row last", () => {
    const reading = computeWrapperBasis(input());

    // `amu` at $710.10 is the cheapest row even though it does not count.
    expect(reading.quotes[0]?.symbol).toBe("amu");
    expect(reading.quotes[reading.quotes.length - 1]?.coinId).toBe(
      "micron-technology-stove-tokenized-stock",
    );
    expect(reading.quotes[reading.quotes.length - 1]?.priceUsd).toBeNull();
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
    expect(reading.countedCount).toBe(7);
  });

  it("names the dearest counted wrapper, not the highest price in the file", () => {
    // `eqmu` printed $719.93, above the counted maximum, but its $19,465 volume is below
    // the floor. The range line must be built from the counted set, or it would describe
    // a width the arithmetic never used.
    const reading = computeWrapperBasis(input());

    expect(reading.dearest?.coinId).toBe("micron-technology-robinhood-tokenized-stock");
    expect(reading.dearest?.priceUsd).toBeCloseTo(718.36, 2);
  });

  it("keeps the asset identity the caller resolved, rather than deriving one", () => {
    const reading = computeWrapperBasis(input());

    expect(reading.rwaId).toBe("micron-technology");
    expect(reading.rwaName).toBe("Micron Technology");
    expect(reading.rwaAssetType).toBe("stock");
  });

  it("reproduces the published spread for every recorded asset", () => {
    // The three committed scans, each with the pool's own mint. These are the numbers the
    // panel prints, so a change in the arithmetic shows up here as a different figure.
    const cases = [
      {
        rwaId: "micron-technology",
        mint: MU_MINT,
        expected: 0.1482,
      },
      {
        rwaId: "spacex",
        mint: "SPCXxcqXj6e5dJDVNovHN8744zkbhM2bYudU45BimGb",
        expected: 0.7448,
      },
      {
        rwaId: "sk-hynix",
        mint: "SKHYhSjuRWHgikq8eRKbtBbpABgJSkd7ytQV14i9EQ3",
        expected: 1.0419,
      },
    ];

    for (const { rwaId, mint, expected } of cases) {
      const reading = computeWrapperBasis(
        input({
          thisMint: mint,
          quotes: recordedQuotes(rwaId),
          rwaId,
          rwaName: scan(rwaId).rwaName,
          rwaAssetType: scan(rwaId).rwaAssetType,
          minLiquidityUsd: scan(rwaId).minLiquidityUsd,
        }),
      );

      expect(reading.spreadPct, rwaId).toBeCloseTo(expected, 4);
      expect(reading.unavailable, rwaId).toBeNull();
    }
  });
});

describe("computeWrapperBasis on the states the recorded scan cannot produce", () => {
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
          quote({ coinId: "this", priceUsd: 716.27, mint: MU_MINT }),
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
          quote({ coinId: "this", priceUsd: 714.08, mint: MU_MINT }),
          quote({ coinId: "dearer", priceUsd: 721.69, volumeUsd: 3_370_660 }),
        ],
      }),
    );

    expect(reading.spreadPct).toBe(0);
    expect(reading.unavailable).toBeNull();
  });

  it("carries the truncated flag, so no screen can print the spread as exact", () => {
    expect(computeWrapperBasis(input({ truncated: true })).truncated).toBe(true);
  });

  it("leaves the reading with no this-wrapper when the pool's mint is unknown", () => {
    const reading = computeWrapperBasis(input({ thisMint: null }));

    expect(reading.thisWrapper).toBeNull();
    expect(reading.unavailable).toBe("this-pool-not-counted");
  });
});
