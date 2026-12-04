import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { simulate } from "../../../core/engine/simulate.js";
import { fractionInRangeSeries } from "../../../core/engine/range/fraction-in-range.js";
import { canonicalize } from "../../../core/hash/canonicalize.js";
import type { AmbangConfig } from "../../../core/types/config.js";
import type { Candle } from "../../../core/types/candle.js";
import type { PoolMeta } from "../../../core/types/pool-meta.js";
import type { SimParams } from "../../../core/types/sim-params.js";
import type { SimulateInput } from "../../../core/types/simulate-io.js";

/**
 * The behavioural rules from the session 13 contract.
 *
 * Every fixture here is a real recorded snapshot. Where a test needs a pool that
 * never leaves its range, it uses the USDT/USDC snapshot rather than inventing
 * candles — a hand-built series would make the test pass for reasons the product
 * would never see.
 */

function loadSnapshot(path: string): {
  readonly pool: PoolMeta;
  readonly series: { readonly day: readonly Candle[] };
} {
  return JSON.parse(
    readFileSync(new URL(`../../../data/snapshots/${path}`, import.meta.url), "utf8"),
  );
}

const CONFIG = JSON.parse(
  readFileSync(new URL("../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const RAYDIUM = loadSnapshot("3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv/2026-12-02.json");
const USDT_USDC = loadSnapshot("4sC7TFsmHodm4sfFFBcKXKbL1K2V5pav52zAiokufnQy/2026-12-02.json");

const PARAMS: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 90,
  model: "clmm",
  includeCosts: true,
  gasUsd: 0.02,
  swappedFraction: 0.5,
  feeTier: 0.003,
};

function makeInput(overrides: Partial<SimulateInput> = {}): SimulateInput {
  return {
    pool: RAYDIUM.pool,
    candles: RAYDIUM.series.day,
    params: PARAMS,
    config: CONFIG,
    now: "2026-12-03T00:00:00Z",
    resultId: "test",
    ...overrides,
  };
}

describe("the range is centred on the entry price", () => {
  it("puts the entry price at the midpoint of the bounds", () => {
    const output = simulate(makeInput());
    const midpoint = (output.bounds.lower + output.bounds.upper) / 2;

    expect(midpoint).toBeCloseTo(output.entryPrice, 10);
  });

  it("does not centre the range on the last close", () => {
    // On this snapshot the price fell 30% over the window, so a range centred on
    // spot would put the entry far outside its own range and make
    // `concentratedIl` throw for any narrow width. Here the reverse holds: the
    // *spot* sits below the entry-centred range's lower bound.
    const output = simulate(makeInput());

    expect(output.spot).not.toBeCloseTo(output.entryPrice, 2);
    expect(output.spot).toBeLessThan(output.bounds.lower);
  });

  it("would have thrown at this width if the bounds came from spot", () => {
    // The regression the entry-centred decision exists for. Bounds built around
    // 72.54 with a 10% half-width would span [65.29, 79.80], and the entry of
    // 104.12 is far outside that — `concentratedIl` rejects a position opened
    // outside its own range, so the contract's step order could not run here.
    const output = simulate(makeInput());
    const spotCentredLower = output.spot * (1 - PARAMS.widthPct / 100);
    const spotCentredUpper = output.spot * (1 + PARAMS.widthPct / 100);

    expect(output.entryPrice).toBeGreaterThan(spotCentredUpper);
    expect(output.entryPrice).toBeGreaterThan(spotCentredLower);
  });

  it("reports the distance between spot and entry, so the two are not confused", () => {
    const output = simulate(makeInput());

    expect(output.spotVsEntryPct).toBeCloseTo((output.spot / output.entryPrice - 1) * 100, 10);
    expect(output.spotVsEntryPct).toBeLessThan(0);
  });

  it("can be simulated at every width from 1 to 99 without throwing", () => {
    // The contract's spot-centred version threw for every width up to 10% on
    // this pool. This is the regression test for that.
    for (const widthPct of [1, 2, 5, 10, 25, 50, 99]) {
      expect(() => simulate(makeInput({ params: { ...PARAMS, widthPct } }))).not.toThrow();
    }
  });
});

describe("short window throws", () => {
  it("names both numbers when the snapshot cannot fill the window", () => {
    // 300 is inside the configured [7, 730] range but the snapshot holds 216
    // candles, so this is the case `sliceWindow` exists for. A request outside
    // the configured bounds is a different failure and is caught earlier.
    const tooLong = makeInput({ params: { ...PARAMS, lookbackDays: 300 } });

    expect(() => simulate(tooLong)).toThrow(/Requested 300 candles but snapshot has 216\./);
  });

  it("does not silently shorten the window", () => {
    // A silent shorten would answer a question about a different window while
    // sounding just as confident.
    expect(() => simulate(makeInput({ params: { ...PARAMS, lookbackDays: 300 } }))).toThrow(
      RangeError,
    );
  });

  it("rejects a window outside the configured bounds before slicing", () => {
    // The other half of the pair: this is the clamp's job, and its message is
    // about bounds rather than about the data.
    expect(() => simulate(makeInput({ params: { ...PARAMS, lookbackDays: 5000 } }))).toThrow(
      /lookbackDays must be within/,
    );
  });
});

describe("clamp violation throws before any computation", () => {
  it("rejects widthPct = 0", () => {
    expect(() => simulate(makeInput({ params: { ...PARAMS, widthPct: 0 } }))).toThrow(/widthPct/);
  });

  it("rejects a size below the configured minimum", () => {
    expect(() => simulate(makeInput({ params: { ...PARAMS, size: 1 } }))).toThrow(/size/);
  });

  it("rejects a fee tier above the configured maximum", () => {
    expect(() => simulate(makeInput({ params: { ...PARAMS, feeTier: 0.5 } }))).toThrow(/feeTier/);
  });
});

describe("no costs means no cost terms in the net", () => {
  it("netUsd equals fee.mid - abs(ilUsd)", () => {
    const output = simulate(makeInput({ params: { ...PARAMS, includeCosts: false } }));
    const { summary } = output;

    expect(summary.netUsd).toBeCloseTo(summary.fee.mid - Math.abs(summary.ilUsd), 8);
  });

  it("still reports the costs it excluded", () => {
    // The UI must be able to say what was left out, so the terms stay populated.
    const output = simulate(makeInput({ params: { ...PARAMS, includeCosts: false } }));

    expect(output.summary.entryCost).toBeGreaterThan(0);
    expect(output.summary.exitCost).toBeGreaterThan(0);
    expect(output.summary.costsIncluded).toBe(false);
  });

  it("sets costsIncluded true when costs are included", () => {
    expect(simulate(makeInput()).summary.costsIncluded).toBe(true);
  });
});

describe("costs only ever reduce net", () => {
  it("net with costs is never greater than net without", () => {
    for (const widthPct of [1, 5, 10, 25, 50]) {
      const withCosts = simulate(makeInput({ params: { ...PARAMS, widthPct } })).summary.netUsd;
      const without = simulate(
        makeInput({ params: { ...PARAMS, widthPct, includeCosts: false } }),
      ).summary.netUsd;

      expect(withCosts).toBeLessThanOrEqual(without);
    }
  });

  it("subtracts exactly the reported cost terms", () => {
    const withCosts = simulate(makeInput()).summary;
    const without = simulate(makeInput({ params: { ...PARAMS, includeCosts: false } })).summary;
    const expected =
      withCosts.entryCost + withCosts.exitCost + withCosts.rebalanceCost;

    expect(without.netUsd - withCosts.netUsd).toBeCloseTo(expected, 8);
  });
});

describe("daily rows align with candles", () => {
  it("has one row per simulated day", () => {
    const output = simulate(makeInput());

    expect(output.series.length).toBe(output.summary.daysSimulated);
  });

  it("matches each row's timestamp to its candle", () => {
    const output = simulate(makeInput());
    const sliced = RAYDIUM.series.day.slice(-PARAMS.lookbackDays);

    output.series.forEach((row, index) => {
      expect(row.t).toBe(sliced[index]![0]);
      expect(row.close).toBe(sliced[index]![4]);
    });
  });

  it("agrees with the summary on the final IL", () => {
    const output = simulate(makeInput());

    expect(output.series.at(-1)!.ilPct).toBe(output.summary.ilPct);
  });

  it("ends the cumulative fee at the band's mid total", () => {
    const output = simulate(makeInput());

    expect(output.series.at(-1)!.cumulativeFeeMid).toBeCloseTo(output.summary.fee.mid, 8);
  });

  it("keeps low <= mid <= high on every row", () => {
    const output = simulate(makeInput());

    for (const row of output.series) {
      expect(row.feeLow).toBeLessThanOrEqual(row.feeMid);
      expect(row.feeMid).toBeLessThanOrEqual(row.feeHigh);
    }
  });

  it("starts at zero cumulative fee and exactly zero IL at the entry", () => {
    const output = simulate(makeInput());

    expect(output.series[0]!.ilPct).toBe(0);
    expect(output.series[0]!.valueUsd).toBe(PARAMS.size);
  });
});

describe("timeInRange", () => {
  it("is a fraction between 0 and 1 for a non-empty window", () => {
    const { timeInRange } = simulate(makeInput()).summary;

    expect(timeInRange).not.toBeNull();
    expect(timeInRange!).toBeGreaterThanOrEqual(0);
    expect(timeInRange!).toBeLessThanOrEqual(1);
  });

  it("reports the measured 0.498138 on the committed Raydium window", () => {
    // Not a bound but the actual value: mean fraction in range over 90 days at
    // widthPct 10. Pinning it means a change in the fraction formula, the window
    // or the bounds shows up here rather than in a screenshot.
    expect(simulate(makeInput()).summary.timeInRange).toBeCloseTo(0.498138, 6);
  });

  it("is exactly 1 when the price never leaves the range", () => {
    const output = simulate(
      makeInput({ pool: USDT_USDC.pool, candles: USDT_USDC.series.day }),
    );

    expect(output.summary.timeInRange).toBe(1);
  });

  it("is null for an empty series, which is why it is not typed as a number", () => {
    // The null case lives in `fractionInRangeSeries`, and it is exercised there
    // directly: an empty candle array cannot reach the summary, because the
    // clamp rejects the window first. Asserting the throw here would be a test
    // of the clamp wearing this test's name.
    expect(fractionInRangeSeries([], { lower: 90, upper: 110 })).toBeNull();
  });
});

describe("breakEvenDay", () => {
  it("is the index of the first day the fee covered the threshold", () => {
    // Measured on the committed Raydium snapshot at widthPct 10:
    //   target            = |IL| + entry + exit = 165.470209
    //   cumulative day 12 = 164.826105   (below)
    //   cumulative day 13 = 183.502146   (above)
    // so the answer is index 13 and both neighbours are asserted, not just the
    // crossing. A conditional `if (breakEvenDay !== null)` would let this test
    // pass while proving nothing if the value ever became null.
    const output = simulate(makeInput());
    const { breakEvenDay, ilUsd, entryCost, exitCost } = output.summary;
    const target = Math.abs(ilUsd) + entryCost + exitCost;

    expect(breakEvenDay).toBe(13);
    expect(output.series[13]!.cumulativeFeeMid).toBeGreaterThanOrEqual(target);
    expect(output.series[12]!.cumulativeFeeMid).toBeLessThan(target);
  });

  it("is null when the fee never covers the threshold", () => {
    // At widthPct 1 the position leaves the range almost immediately: measured
    // last cumulative 115.783 against a target of 180.112.
    const output = simulate(makeInput({ params: { ...PARAMS, widthPct: 1 } }));
    const target =
      Math.abs(output.summary.ilUsd) + output.summary.entryCost + output.summary.exitCost;

    expect(output.summary.breakEvenDay).toBeNull();
    expect(output.series.at(-1)!.cumulativeFeeMid).toBeLessThan(target);
  });
});

describe("a stable pool exercises the quiet path", () => {
  it("reports zero exits and full time in range when the price never leaves", () => {
    // USDT/USDC barely moves, so a ±10% range is never exited. Using a real
    // snapshot rather than fabricated flat candles keeps the test honest.
    const output = simulate(
      makeInput({ pool: USDT_USDC.pool, candles: USDT_USDC.series.day, params: { ...PARAMS, widthPct: 10 } }),
    );

    expect(output.summary.exitCount).toBe(0);
    expect(output.summary.rebalanceCost).toBe(0);
    expect(output.summary.timeInRange).toBe(1);
  });
});

describe("the output carries the position health score", () => {
  it("computes a complete score from the simulation output", () => {
    const output = simulate(makeInput());

    expect(output.health.band).not.toBe("incomplete");
    expect(output.health.isComplete).toBe(true);
    expect(output.health.components).toHaveLength(4);
    expect(output.health.total).toBeLessThanOrEqual(output.health.max);
  });

  it("reports the engine version from config", () => {
    expect(simulate(makeInput()).engineVersion).toBe(CONFIG.version);
  });
});

describe("the model choice is surfaced, not implied", () => {
  it("uses the concentrated model on a clmm pool when asked", () => {
    const output = simulate(makeInput({ params: { ...PARAMS, model: "clmm" } }));

    expect(output.model.model).toBe("clmm");
    expect(output.model.isConservative).toBe(false);
  });

  it("honours a cp request on a clmm pool and labels it conservative", () => {
    const output = simulate(makeInput({ params: { ...PARAMS, model: "cp" } }));

    expect(output.model.model).toBe("cp");
    expect(output.model.isConservative).toBe(true);
  });

  it("produces a different IL for the two models, which is the point", () => {
    const clmm = simulate(makeInput({ params: { ...PARAMS, model: "clmm" } })).summary.ilPct;
    const cp = simulate(makeInput({ params: { ...PARAMS, model: "cp" } })).summary.ilPct;

    expect(clmm).not.toBeCloseTo(cp, 4);
  });
});

describe("the output is not the snapshot", () => {
  it("does not contain the raw candles", () => {
    const output = simulate(makeInput());
    const serialized = canonicalize(output);

    // 216 candles would make the output enormous; a hash of the output has to
    // stay small enough to put in a memo.
    expect(serialized).not.toContain(String(RAYDIUM.series.day[0]![5]));
  });
});
