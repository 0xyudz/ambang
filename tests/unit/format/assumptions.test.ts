import { describe, it, expect } from "vitest";

import {
  feeAssumption,
  ilAssumption,
  netAssumption,
} from "../../../core/format/assumptions.js";
import type { AssumptionInput } from "../../../core/format/assumptions.js";

/**
 * Exact strings. The wording is a product decision, not a detail, and
 * `toContain` would let it drift one word at a time.
 *
 * Every case builds an explicit `AssumptionInput` so the test shows the reader
 * what produces each sentence.
 */

function input(overrides: Partial<AssumptionInput> = {}): AssumptionInput {
  return {
    feeTier: { value: 0.0025, source: "dex-default" },
    tvlBand: { low: 280, mid: 435, high: 590 },
    model: "clmm",
    isConservative: false,
    slippagePct: 0.1,
    entryCost: 3,
    exitCost: 3,
    rebalanceCount: 3,
    ...overrides,
  };
}

describe("feeAssumption", () => {
  it("names the fee tier, the source, the constant-TVL assumption and the band", () => {
    expect(feeAssumption(input())).toBe(
      "Fee      fee tier 0,25% dari default DEX \u00b7 TVL diasumsikan konstan \u00b7 " +
        "rentang $280\u2013$590 \u00b7 perkiraan, bukan dari API",
    );
  });

  it("omits the caveat only when the value really came from the API", () => {
    const line = feeAssumption(input({ feeTier: { value: 0.0025, source: "api" } }));
    expect(line).toBe(
      "Fee      fee tier 0,25% dari API \u00b7 TVL diasumsikan konstan \u00b7 rentang $280\u2013$590",
    );
    expect(line).not.toContain("perkiraan");
  });

  it("marks a user-supplied fee as an estimate", () => {
    const line = feeAssumption(input({ feeTier: { value: 0.003, source: "user" } }));
    expect(line).toBe(
      "Fee      fee tier 0,30% dari input Anda \u00b7 TVL diasumsikan konstan \u00b7 " +
        "rentang $280\u2013$590 \u00b7 perkiraan, bukan dari API",
    );
  });

  it("marks a DEX-default fee as an estimate", () => {
    expect(feeAssumption(input())).toContain("perkiraan, bukan dari API");
  });

  it("formats the tier as a fraction, not as percentage points", () => {
    // 0.0025 must read 0,25%, not 0,00%.
    const line = feeAssumption(input({ feeTier: { value: 0.0025, source: "api" } }));
    expect(line).toContain("fee tier 0,25%");
    expect(line).not.toContain("fee tier 0,00%");
  });

  it("never emits a fee without the band", () => {
    expect(feeAssumption(input())).toContain("rentang $280\u2013$590");
  });
});

describe("ilAssumption", () => {
  it("states the model and the entry price", () => {
    expect(ilAssumption(input())).toBe("IL       model CLMM \u00b7 masuk $435,00");
  });

  it("says CP when the constant-product model was used", () => {
    expect(ilAssumption(input({ model: "cp" }))).toBe("IL       model CP \u00b7 masuk $435,00");
  });

  it("appends the conservative caveat when the estimate is conservative", () => {
    expect(ilAssumption(input({ isConservative: true }))).toBe(
      "IL       model CLMM \u00b7 masuk $435,00 \u00b7 estimasi konservatif",
    );
  });

  it("does not append the caveat when it is false", () => {
    expect(ilAssumption(input({ isConservative: false }))).not.toContain("konservatif");
  });
});

describe("netAssumption", () => {
  it("sums entry and exit cost and names the rebalance count and slippage", () => {
    expect(netAssumption(input())).toBe(
      "Net      termasuk biaya masuk/keluar $6,00 \u00b7 3 rebalance \u00b7 slippage 0,10%",
    );
  });

  it("sums the two cost legs rather than showing one of them", () => {
    expect(netAssumption(input({ entryCost: 2.5, exitCost: 4.5 }))).toContain(
      "biaya masuk/keluar $7,00",
    );
  });

  it("renders a zero rebalance count honestly", () => {
    expect(netAssumption(input({ rebalanceCount: 0 }))).toContain("0 rebalance");
  });

  it("formats slippage as percentage points, not as a fraction", () => {
    // slippagePct is already points: 0.1 means 0.1%, not 10%.
    const line = netAssumption(input({ slippagePct: 0.1 }));
    expect(line).toContain("slippage 0,10%");
    expect(line).not.toContain("slippage 10,00%");
  });
});

describe("a missing TVL band throws rather than degrading", () => {
  const brokenBands = [
    { label: "NaN in the low edge", band: { low: Number.NaN, mid: 435, high: 590 } },
    { label: "Infinity in the high edge", band: { low: 280, mid: 435, high: Number.POSITIVE_INFINITY } },
    { label: "unordered edges", band: { low: 590, mid: 435, high: 280 } },
  ];

  for (const { label, band } of brokenBands) {
    it(`throws for ${label}`, () => {
      expect(() => feeAssumption(input({ tvlBand: band }))).toThrow(RangeError);
      expect(() => ilAssumption(input({ tvlBand: band }))).toThrow(RangeError);
      expect(() => netAssumption(input({ tvlBand: band }))).toThrow(RangeError);
    });
  }

  it("states why the band is required", () => {
    const band = { low: Number.NaN, mid: 435, high: 590 };
    expect(() => feeAssumption(input({ tvlBand: band }))).toThrow(/TVL band must be three finite/);
  });
});

describe("the three lines share one shape", () => {
  it("pads each label to the same column", () => {
    const lines = [feeAssumption(input()), ilAssumption(input()), netAssumption(input())];
    for (const line of lines) {
      // "Fee      ", "IL       ", "Net      " — nine characters before the text.
      expect(line.slice(0, 9)).toMatch(/^(Fee|IL|Net) +$/);
    }
  });

  it("uses the middle dot as the only separator", () => {
    expect(feeAssumption(input())).toContain(" \u00b7 ");
  });
});
