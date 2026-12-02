import { describe, it, expect } from "vitest";

import { buildDailyRows, holdValue } from "../../../core/engine/series.js";
import { computeBounds } from "../../../core/engine/range/bounds.js";
import type { Candle } from "../../../core/types/candle.js";
import type { DailyFeeBand } from "../../../core/engine/fees/sensitivity-band.js";

/**
 * The daily rows are what the chart draws, so two properties matter more than
 * anything else: every row is measured from the **entry price** (not from the
 * previous day), and the last row agrees with the summary. A chart that quietly
 * measured day-to-day would be a picture of price changes rather than of the
 * position.
 */

const BOUNDS = computeBounds(100, 10);

function candle(close: number, volumeUsd = 1_000): Candle {
  return [1_700_000_000, close, close, close, close, volumeUsd];
}

function flatFees(count: number, value = 1): readonly DailyFeeBand[] {
  return Array.from({ length: count }, () => ({ low: value, mid: value, high: value }));
}

describe("buildDailyRows", () => {
  it("returns one row per candle", () => {
    const candles = [candle(100), candle(105), candle(95)];

    expect(buildDailyRows({
      candles,
      bounds: BOUNDS,
      model: "cp",
      entryPrice: 100,
      sizeUsd: 1000,
      feeDaily: flatFees(3),
    })).toHaveLength(3);
  });

  it("carries the candle's timestamp and close unchanged", () => {
    const rows = buildDailyRows({
      candles: [candle(100), candle(105)],
      bounds: BOUNDS,
      model: "cp",
      entryPrice: 100,
      sizeUsd: 1000,
      feeDaily: flatFees(2),
    });

    expect(rows[1]!.t).toBe(candle(105)[0]);
    expect(rows[1]!.close).toBe(105);
  });

  it("measures IL from the entry price, not from the previous row", () => {
    // Two rows that both close at 105 give the same IL. Measured day-to-day the
    // second would be 0, which is the bug this pins.
    const rows = buildDailyRows({
      candles: [candle(100), candle(105), candle(105)],
      bounds: BOUNDS,
      model: "cp",
      entryPrice: 100,
      sizeUsd: 1000,
      feeDaily: flatFees(3),
    });

    expect(rows[1]!.ilPct).toBeCloseTo(rows[2]!.ilPct, 12);
    expect(rows[1]!.ilPct).not.toBe(0);
  });

  it("starts at exactly zero IL and the full position value", () => {
    const rows = buildDailyRows({
      candles: [candle(100), candle(120)],
      bounds: BOUNDS,
      model: "cp",
      entryPrice: 100,
      sizeUsd: 1000,
      feeDaily: flatFees(2),
    });

    expect(rows[0]!.ilPct).toBe(0);
    expect(rows[0]!.valueUsd).toBe(1000);
  });

  it("derives valueUsd from ilPct and the position size", () => {
    const rows = buildDailyRows({
      candles: [candle(100), candle(120)],
      bounds: BOUNDS,
      model: "cp",
      entryPrice: 100,
      sizeUsd: 2500,
      feeDaily: flatFees(2),
    });

    expect(rows[1]!.valueUsd).toBeCloseTo(2500 * (1 + rows[1]!.ilPct), 10);
  });

  it("accumulates the mid fee and ends at its total", () => {
    const fees: readonly DailyFeeBand[] = [
      { low: 1, mid: 2, high: 3 },
      { low: 4, mid: 5, high: 6 },
    ];
    const rows = buildDailyRows({
      candles: [candle(100), candle(100)],
      bounds: BOUNDS,
      model: "cp",
      entryPrice: 100,
      sizeUsd: 1000,
      feeDaily: fees,
    });

    expect(rows[0]!.cumulativeFeeMid).toBe(2);
    expect(rows[1]!.cumulativeFeeMid).toBe(7);
  });

  it("carries all three band values per row", () => {
    const rows = buildDailyRows({
      candles: [candle(100)],
      bounds: BOUNDS,
      model: "cp",
      entryPrice: 100,
      sizeUsd: 1000,
      feeDaily: [{ low: 1, mid: 2, high: 3 }],
    });

    expect(rows[0]!.feeLow).toBe(1);
    expect(rows[0]!.feeMid).toBe(2);
    expect(rows[0]!.feeHigh).toBe(3);
  });

  it("reports each day's own fraction in range", () => {
    // 100 is inside [90, 110]; 200 is not.
    const rows = buildDailyRows({
      candles: [candle(100), candle(200)],
      bounds: BOUNDS,
      model: "cp",
      entryPrice: 100,
      sizeUsd: 1000,
      feeDaily: flatFees(2),
    });

    expect(rows[0]!.fractionInRange).toBe(1);
    expect(rows[1]!.fractionInRange).toBe(0);
  });

  it("uses the CLMM model when asked, and disagrees with cp at a tight range", () => {
    const tight = computeBounds(100, 1);
    const args = {
      candles: [candle(100), candle(105)],
      bounds: tight,
      entryPrice: 100,
      sizeUsd: 1000,
      feeDaily: flatFees(2),
    };

    const clmm = buildDailyRows({ ...args, model: "clmm" });
    const cp = buildDailyRows({ ...args, model: "cp" });

    expect(clmm[1]!.ilPct).not.toBeCloseTo(cp[1]!.ilPct, 4);
  });

  it("returns an empty array for an empty series", () => {
    expect(
      buildDailyRows({
        candles: [],
        bounds: BOUNDS,
        model: "cp",
        entryPrice: 100,
        sizeUsd: 1000,
        feeDaily: [],
      }),
    ).toEqual([]);
  });
});

describe("holdValue", () => {
  it("returns the full position when the price did not move", () => {
    const held = holdValue({
      model: "cp",
      bounds: BOUNDS,
      entryPrice: 100,
      finalPrice: 100,
      sizeUsd: 1000,
    });

    expect(held).toBeCloseTo(1000, 10);
  });

  it("tracks half the price move on a constant-product position", () => {
    // Half the value is in the volatile token, so a doubling gives 1.5x.
    const held = holdValue({
      model: "cp",
      bounds: BOUNDS,
      entryPrice: 100,
      finalPrice: 200,
      sizeUsd: 1000,
    });

    expect(held).toBeCloseTo(1500, 10);
  });

  it("never loses money on a constant-product hold when the price rises", () => {
    const held = holdValue({
      model: "cp",
      bounds: BOUNDS,
      entryPrice: 100,
      finalPrice: 150,
      sizeUsd: 1000,
    });

    expect(held).toBeGreaterThan(1000);
  });

  it("matches an independent derivation of the entry composition's value", () => {
    // The concentrated module owns this calculation; this is the delegation
    // test. A hand-rolled copy here would drift from it.
    //
    // Derivation, for range [90, 110] entered at 100 with $1,000:
    //   L  = 1000 / (2*sqrt(100) - sqrt(90) - 100/sqrt(110)) = 1021.9294543357571
    //   x0 = 1021.9294543357571 * (1/sqrt(100) - 1/sqrt(110)) = 4.755795077845083
    //   y0 = 1021.9294543357571 * (sqrt(100) - sqrt(90))     = 524.420492215491
    //   held at 120 = x0 * 120 + y0 = 1095.115901556901
    const held = holdValue({
      model: "clmm",
      bounds: BOUNDS,
      entryPrice: 100,
      finalPrice: 120,
      sizeUsd: 1000,
    });

    expect(held).toBeCloseTo(1095.115901556901, 8);
  });

  it("beats the in-pool position when the price rises, which is what IL means", () => {
    // The same entry composition, left in the pool and rebalanced by the curve,
    // is worth 1023.2124879882888 at 120. Holding it is worth more; the gap is
    // the impermanent loss, and it is why `netVsHodlUsd` exists.
    const held = holdValue({
      model: "clmm",
      bounds: BOUNDS,
      entryPrice: 100,
      finalPrice: 120,
      sizeUsd: 1000,
    });

    expect(held).toBeGreaterThan(1023.2124879882888);
  });

  it("returns exactly the size at the entry price for either model", () => {
    for (const model of ["cp", "clmm"] as const) {
      expect(
        holdValue({ model, bounds: BOUNDS, entryPrice: 100, finalPrice: 100, sizeUsd: 500 }),
      ).toBeCloseTo(500, 6);
    }
  });
});
