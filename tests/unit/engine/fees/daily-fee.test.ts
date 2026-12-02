import { describe, it, expect } from "vitest";

import {
  computeDailyFee,
  computeFeeSeries,
} from "../../../../core/engine/fees/daily-fee.js";
import type { Candle } from "../../../../core/types/candle.js";

/**
 * Test 5 from the brief: when the price is outside the range every day, the
 * total fee is **exactly** zero, not approximately zero.
 *
 * That distinction is load-bearing. The verdict compares fee against cost, so a
 * residue of `1e-18` from a position that never earned anything would clear a
 * `fee > 0` check and let an out-of-range position report a positive fee.
 */

const BOUNDS = { lower: 90, upper: 110 };

/** A candle with a given high/low and USD volume. */
function candle(low: number, high: number, volumeUsd = 1_000_000): Candle {
  return [1_700_000_000, low, high, low, high, volumeUsd];
}

describe("the daily formula", () => {
  it("multiplies the four factors", () => {
    const fee = computeDailyFee({
      volumeUsd: 1_000_000,
      feeTier: 0.003,
      share: 0.01,
      fractionInRange: 0.5,
    });

    expect(fee).toBeCloseTo(1_000_000 * 0.003 * 0.01 * 0.5, 12);
  });

  it("scales linearly in each factor", () => {
    const base = { volumeUsd: 1_000_000, feeTier: 0.003, share: 0.01, fractionInRange: 1 };

    expect(computeDailyFee({ ...base, volumeUsd: 2_000_000 })).toBeCloseTo(
      computeDailyFee(base) * 2,
      12,
    );
    expect(computeDailyFee({ ...base, feeTier: 0.006 })).toBeCloseTo(
      computeDailyFee(base) * 2,
      12,
    );
    expect(computeDailyFee({ ...base, share: 0.02 })).toBeCloseTo(computeDailyFee(base) * 2, 12);
    expect(computeDailyFee({ ...base, fractionInRange: 0.5 })).toBeCloseTo(
      computeDailyFee(base) * 0.5,
      12,
    );
  });
});

describe("test 5 — zero is exact, not approximate", () => {
  it("returns exactly 0 when the fraction in range is 0", () => {
    const fee = computeDailyFee({
      volumeUsd: 1_000_000,
      feeTier: 0.003,
      share: 0.01,
      fractionInRange: 0,
    });

    // `=== 0`, not `toBeCloseTo(0)`. Object.is rejects -0 as well.
    expect(fee).toBe(0);
    expect(Object.is(fee, -0)).toBe(false);
  });

  it("returns exactly 0 for every zero factor", () => {
    const full = { volumeUsd: 1_000_000, feeTier: 0.003, share: 0.01, fractionInRange: 1 };

    for (const key of ["volumeUsd", "feeTier", "share", "fractionInRange"] as const) {
      expect(computeDailyFee({ ...full, [key]: 0 })).toBe(0);
    }
  });

  it("totals exactly 0 for a series that never enters the range", () => {
    // Every candle is far above the bounds, so fractionInRange is 0 every day.
    const series = Array.from({ length: 90 }, () => candle(500, 600));

    const result = computeFeeSeries(series, { feeTier: 0.003, share: 0.01 }, BOUNDS);

    expect(result.total).toBe(0);
    expect(result.daily).toHaveLength(90);
    expect(result.daily.every((fee) => fee === 0)).toBe(true);
  });
});

describe("computeFeeSeries", () => {
  it("returns one value per candle", () => {
    const series = [candle(95, 105), candle(95, 105), candle(500, 600)];
    const result = computeFeeSeries(series, { feeTier: 0.003, share: 0.01 }, BOUNDS);

    expect(result.daily).toHaveLength(3);
  });

  it("total equals the sum of the daily values", () => {
    const series = [candle(95, 105), candle(80, 100), candle(500, 600)];
    const result = computeFeeSeries(series, { feeTier: 0.003, share: 0.01 }, BOUNDS);

    const sum = result.daily.reduce((acc, fee) => acc + fee, 0);
    expect(result.total).toBeCloseTo(sum, 12);
  });

  it("scales the day's fee by how much of the day was in range", () => {
    // [80, 100] on [90, 110] is half in range.
    const halfDay = computeFeeSeries([candle(80, 100)], { feeTier: 0.003, share: 0.01 }, BOUNDS);
    const fullDay = computeFeeSeries([candle(90, 110)], { feeTier: 0.003, share: 0.01 }, BOUNDS);

    expect(halfDay.total).toBeCloseTo(fullDay.total * 0.5, 12);
  });

  it("uses each candle's own volume", () => {
    const quiet = candle(95, 105, 1_000);
    const busy = candle(95, 105, 100_000);
    const result = computeFeeSeries([quiet, busy], { feeTier: 0.003, share: 0.01 }, BOUNDS);

    expect(result.daily[1]!).toBeCloseTo(result.daily[0]! * 100, 10);
  });

  it("returns total 0 and no days for an empty series", () => {
    const result = computeFeeSeries([], { feeTier: 0.003, share: 0.01 }, BOUNDS);

    expect(result.total).toBe(0);
    expect(result.daily).toEqual([]);
  });

  it("earns nothing outside the range even with enormous volume", () => {
    const result = computeFeeSeries(
      [candle(1_000, 2_000, 1e12)],
      { feeTier: 0.003, share: 0.01 },
      BOUNDS,
    );

    expect(result.total).toBe(0);
  });
});

describe("invalid input throws", () => {
  const valid = { volumeUsd: 1_000_000, feeTier: 0.003, share: 0.01, fractionInRange: 1 };

  it("rejects a negative factor", () => {
    for (const key of ["volumeUsd", "feeTier", "share", "fractionInRange"] as const) {
      expect(() => computeDailyFee({ ...valid, [key]: -1 })).toThrow(new RegExp(key));
    }
  });

  it("rejects a non-finite factor", () => {
    expect(() => computeDailyFee({ ...valid, volumeUsd: Number.NaN })).toThrow(RangeError);
    expect(() =>
      computeDailyFee({ ...valid, fractionInRange: Number.POSITIVE_INFINITY }),
    ).toThrow(RangeError);
  });

  it("rejects a fraction above 1, which is not a fraction", () => {
    // A fraction above 1 would mean the position earned more than the whole day's
    // volume supports. `fractionInRange` clamps to [0, 1], so a value above 1
    // arriving here means a caller bypassed it.
    expect(() => computeDailyFee({ ...valid, fractionInRange: 1.5 })).toThrow(/at most 1/);
  });
});
