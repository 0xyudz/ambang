import { describe, it, expect } from "vitest";

import {
  feeAssumption,
  ilAssumption,
  netAssumption,
} from "../../../core/format/assumptions.js";
import { LABEL_COLUMN } from "../../../core/format/labelled-line.js";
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
    feeBand: { low: 280, mid: 435, high: 590 },
    entryPrice: 435,
    model: "clmm",
    isConservative: false,
    slippagePct: 0.1,
    costsIncluded: true,
    entryCost: 3,
    exitCost: 3,
    rebalanceCount: 3,
    ...overrides,
  };
}

describe("feeAssumption", () => {
  it("names the fee tier, the source, the constant-TVL assumption and the band", () => {
    expect(feeAssumption(input())).toBe(
      "Fee       fee tier 0.25% \u2014 a typical tier for this venue, not your pool's tier " +
        "\u00b7 TVL assumed constant \u00b7 band $280\u2013$590",
    );
  });

  it("omits the caveat only when the value really came from the API", () => {
    const line = feeAssumption(input({ feeTier: { value: 0.0025, source: "api" } }));
    expect(line).toBe(
      "Fee       fee tier 0.25% \u2014 measured by Coingecko \u00b7 TVL assumed constant " +
        "\u00b7 band $280\u2013$590",
    );
    expect(line).not.toContain("estimate");
  });

  it("marks a user-supplied fee as an estimate", () => {
    const line = feeAssumption(input({ feeTier: { value: 0.003, source: "user" } }));
    expect(line).toBe(
      "Fee       fee tier 0.30% \u2014 from your input \u00b7 TVL assumed constant \u00b7 " +
        "band $280\u2013$590 \u00b7 estimate, not from the API",
    );
  });

  it("does not call a venue-typical tier a default", () => {
    // The wording is the product claim. Raydium CLMM publishes four tiers, Orca
    // nine and PancakeSwap v3 seventeen, so no venue here has one default fee.
    // Saying "the DEX default" told the user their number was the pool's number.
    const line = feeAssumption(input());
    expect(line).not.toContain("the DEX default");
    expect(line).toContain("not your pool's tier");
  });

  it("does not repeat the estimate caveat when the clause already says it", () => {
    // "a typical tier for this venue" is already a disclosure. Appending
    // "estimate, not from the API" would say it twice in one line.
    const line = feeAssumption(input());
    expect(line).not.toContain("estimate, not from the API");
  });

  it("formats the tier as a fraction, not as percentage points", () => {
    // 0.0025 must read 0.25%, not 0.00%.
    const line = feeAssumption(input({ feeTier: { value: 0.0025, source: "api" } }));
    expect(line).toContain("fee tier 0.25%");
    expect(line).not.toContain("fee tier 0.00%");
  });

  it("never emits a fee without the band", () => {
    expect(feeAssumption(input())).toContain("band $280\u2013$590");
  });
});

describe("ilAssumption", () => {
  it("states the model and the entry price", () => {
    expect(ilAssumption(input())).toBe("IL        CLMM model \u00b7 entry $435.00");
  });

  it("says CP when the constant-product model was used", () => {
    expect(ilAssumption(input({ model: "cp" }))).toBe("IL        CP model \u00b7 entry $435.00");
  });

  it("appends the understatement caveat when the model may understate IL", () => {
    // The wording was "conservative estimate", and that word reads as *erring on the
    // safe side* — so a reader infers the true loss is no worse than the figure. For
    // both cases that raise the flag it is the other way round: CP on a concentrated
    // pool reports the smaller IL (repo-measured at k=2, ±1%: CP −5.72% against CLMM
    // −33.06%). The line therefore states the direction of the likely error.
    expect(ilAssumption(input({ isConservative: true }))).toBe(
      "IL        CLMM model \u00b7 entry $435.00 \u00b7 may understate IL",
    );
  });

  it("never calls the estimate conservative, safe, or an upper bound", () => {
    // All four would tell the reader the figure is a ceiling. It is plausibly a floor.
    const line = ilAssumption(input({ isConservative: true }));

    for (const wrong of ["conservative", "safe", "worst case", "upper bound"]) {
      expect(line.toLowerCase(), wrong).not.toContain(wrong);
    }
  });

  it("does not append the caveat when it is false", () => {
    const line = ilAssumption(input({ isConservative: false }));

    expect(line).not.toContain("conservative");
    expect(line).not.toContain("understate");
  });

  it("prints the entry price, not a number borrowed from the fee band", () => {
    // The bug this replaced: `ilAssumption` read `tvlBand.mid` and printed a TVL
    // as `entry $435.00`. A pool with $5.5M of TVL entered at $104 must say
    // $104.12, and the fee band must not be able to move it.
    const line = ilAssumption(
      input({
        entryPrice: 104.12072280825339,
        feeBand: { low: 260.09, mid: 520.14, high: 1040.08 },
      }),
    );

    expect(line).toBe("IL        CLMM model \u00b7 entry $104.12");
    expect(line).not.toContain("520.14");
  });

  it("throws when the entry price is not a price", () => {
    for (const entryPrice of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => ilAssumption(input({ entryPrice }))).toThrow(RangeError);
    }
  });
});

describe("netAssumption", () => {
  it("sums entry and exit cost and names the rebalance count and slippage", () => {
    expect(netAssumption(input())).toBe(
      "Net       including entry/exit cost $6.00 \u00b7 3 rebalance \u00b7 slippage 0.10%",
    );
  });

  it("sums the two cost legs rather than showing one of them", () => {
    expect(netAssumption(input({ entryCost: 2.5, exitCost: 4.5 }))).toContain(
      "entry/exit cost $7.00",
    );
  });

  it("renders a zero rebalance count honestly", () => {
    expect(netAssumption(input({ rebalanceCount: 0 }))).toContain("0 rebalance");
  });

  it("formats slippage as percentage points, not as a fraction", () => {
    // slippagePct is already points: 0.1 means 0.1%, not 10%.
    const line = netAssumption(input({ slippagePct: 0.1 }));
    expect(line).toContain("slippage 0.10%");
    expect(line).not.toContain("slippage 10.00%");
  });

  it("says excluding when the net figure does not contain the costs", () => {
    // The toggle exists so a user can see the fee and IL without the cost model.
    // A line that still said "including" would describe a number that is not on
    // the screen, and the figure and its assumption would disagree.
    const line = netAssumption(input({ costsIncluded: false }));

    expect(line).toBe(
      "Net       excluding entry/exit cost $6.00 \u00b7 3 rebalance \u00b7 slippage 0.10%",
    );
    expect(line).not.toContain("including");
  });

  it("still reports the cost amounts when they are excluded from the net", () => {
    // Excluded from the total, not hidden from the user: the cost is what the
    // toggle lets them ignore, so they must still be able to see it.
    const line = netAssumption(input({ costsIncluded: false, entryCost: 2.5, exitCost: 4.5 }));

    expect(line).toContain("$7.00");
  });
});

describe("a missing fee band throws rather than degrading", () => {
  const brokenBands = [
    { label: "NaN in the low edge", band: { low: Number.NaN, mid: 435, high: 590 } },
    { label: "Infinity in the high edge", band: { low: 280, mid: 435, high: Number.POSITIVE_INFINITY } },
    { label: "unordered edges", band: { low: 590, mid: 435, high: 280 } },
  ];

  for (const { label, band } of brokenBands) {
    it(`throws for ${label}`, () => {
      expect(() => feeAssumption(input({ feeBand: band }))).toThrow(RangeError);
      expect(() => ilAssumption(input({ feeBand: band }))).toThrow(RangeError);
      expect(() => netAssumption(input({ feeBand: band }))).toThrow(RangeError);
    });
  }

  it("states why the band is required", () => {
    const band = { low: Number.NaN, mid: 435, high: 590 };
    expect(() => feeAssumption(input({ feeBand: band }))).toThrow(/fee band must be three finite/);
  });

  it("rejects the inverted TVL band that the fee band is easily confused with", () => {
    // The real `summary.fee.tvlAssumed` from the committed Raydium snapshot. It
    // is ordered high-TVL-first, so it is descending. Passing it here is the
    // exact bug the ordering guard exists to catch: three finite, plausible
    // numbers that would render as `band $11,173,055–$2,793,264`.
    const tvlAssumed = { low: 11_173_054.659, mid: 5_586_527.3295, high: 2_793_263.66475 };

    expect(() => feeAssumption(input({ feeBand: tvlAssumed }))).toThrow(/ordered low <= mid <= high/);
  });
});

describe("the three lines share one shape", () => {
  it("pads each label to the column the shared helper defines", () => {
    // Not a hardcoded 9: the column is `LABEL_COLUMN`, and the point of the
    // assertion is that all five assumption lines in the product agree with it.
    const lines = [feeAssumption(input()), ilAssumption(input()), netAssumption(input())];
    for (const line of lines) {
      expect(line.slice(0, LABEL_COLUMN)).toMatch(/^(Fee|IL|Net) +$/);
      expect(line[LABEL_COLUMN]).not.toBe(" ");
    }
  });

  it("uses the middle dot as the only separator", () => {
    expect(feeAssumption(input())).toContain(" \u00b7 ");
  });
});
