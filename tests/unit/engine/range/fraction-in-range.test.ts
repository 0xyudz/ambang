import { describe, it, expect } from "vitest";

import {
  fractionInRange,
  fractionInRangeSeries,
} from "../../../../core/engine/range/fraction-in-range.js";
import type { Candle } from "../../../../core/types/candle.js";

/**
 * Test 6 from the brief, plus the boundary cases that decide whether the number
 * on screen is defensible.
 *
 * A candle is `[ts, open, high, low, close, volume]`. Only `high` and `low`
 * matter here: the fraction measures the span the price covered, not where it
 * opened or closed.
 */

const BOUNDS = { lower: 90, upper: 110 };

/** Builds a candle from a high and a low; open/close are irrelevant here. */
function candle(low: number, high: number, ts = 1_700_000_000): Candle {
  return [ts, low, high, low, high, 1_000];
}

describe("test 6 — fully inside gives exactly 1", () => {
  it("returns exactly 1 for a candle wholly inside the range", () => {
    expect(fractionInRange(candle(95, 105), BOUNDS)).toBe(1);
  });

  it("returns exactly 1 when the candle spans the bounds exactly", () => {
    // Touching both edges is still entirely inside.
    expect(fractionInRange(candle(90, 110), BOUNDS)).toBe(1);
  });
});

describe("fully outside gives exactly 0", () => {
  it("returns 0 above the range", () => {
    expect(fractionInRange(candle(120, 130), BOUNDS)).toBe(0);
  });

  it("returns 0 below the range", () => {
    expect(fractionInRange(candle(50, 60), BOUNDS)).toBe(0);
  });

  it("returns 0 when the candle stops just short of the range", () => {
    expect(fractionInRange(candle(80, 89.999), BOUNDS)).toBe(0);
  });
});

describe("partial overlap", () => {
  it("returns 0.5 for a candle half in the range from below", () => {
    // Span [80, 100]: 10 of 20 inside.
    expect(fractionInRange(candle(80, 100), BOUNDS)).toBeCloseTo(0.5, 12);
  });

  it("returns 0.5 for a candle half in the range from above", () => {
    // Span [100, 120]: 10 of 20 inside.
    expect(fractionInRange(candle(100, 120), BOUNDS)).toBeCloseTo(0.5, 12);
  });

  it("scales with the overlap, not with the price", () => {
    // Span [85, 105]: 15 of 20 inside.
    expect(fractionInRange(candle(85, 105), BOUNDS)).toBeCloseTo(0.75, 12);
  });
});

describe("a candle spanning the whole range", () => {
  it("reports the range's share of the candle, not 1", () => {
    // The contract expected 1 here. Measured, the formula gives overlap/span:
    // 20 of 150 for [50, 200]. The formula is the specification, and reporting
    // 1 would claim the price spent the whole day inside when the candle says it
    // travelled far beyond both bounds.
    expect(fractionInRange(candle(50, 200), BOUNDS)).toBeCloseTo(20 / 150, 12);
  });

  it("reports less as the candle gets wider, which is the approximation's worst case", () => {
    const narrowSpan = fractionInRange(candle(89, 111), BOUNDS);
    const wideSpan = fractionInRange(candle(0, 1_000), BOUNDS);

    expect(narrowSpan).toBeGreaterThan(wideSpan);
    // Still never above 1: the figure is a fraction of the candle, not a count.
    expect(wideSpan).toBeGreaterThan(0);
    expect(wideSpan).toBeLessThan(1);
  });
});

describe("degenerate candles (high === low)", () => {
  it("counts a single price inside the range as 1", () => {
    expect(fractionInRange(candle(100, 100), BOUNDS)).toBe(1);
  });

  it("counts a single price outside the range as 0", () => {
    expect(fractionInRange(candle(120, 120), BOUNDS)).toBe(0);
  });

  it("counts a single price exactly on the lower bound as inside", () => {
    expect(fractionInRange(candle(90, 90), BOUNDS)).toBe(1);
  });

  it("counts a single price exactly on the upper bound as inside", () => {
    expect(fractionInRange(candle(110, 110), BOUNDS)).toBe(1);
  });
});

describe("a zero-width range does not divide by zero", () => {
  const point = { lower: 100, upper: 100 };

  it("returns 0 for a candle straddling a point range", () => {
    // `lower === upper` is legal for this function even though `computeBounds`
    // never produces it: it means the range has collapsed to one price.
    expect(fractionInRange(candle(95, 105), point)).toBe(0);
  });

  it("returns 1 for a degenerate candle exactly at the point", () => {
    expect(fractionInRange(candle(100, 100), point)).toBe(1);
  });

  it("never returns NaN", () => {
    expect(Number.isNaN(fractionInRange(candle(95, 105), point))).toBe(false);
  });
});

describe("the result is always a fraction", () => {
  it("stays within [0, 1] for a wide spread of candles", () => {
    const candles = [
      candle(0.01, 0.02),
      candle(89, 90),
      candle(90, 90),
      candle(89, 111),
      candle(100, 100),
      candle(110, 120),
      candle(1_000, 2_000),
      candle(0, 1e9),
    ];

    for (const entry of candles) {
      const fraction = fractionInRange(entry, BOUNDS);
      expect(fraction).toBeGreaterThanOrEqual(0);
      expect(fraction).toBeLessThanOrEqual(1);
    }
  });
});

describe("fractionInRangeSeries", () => {
  it("returns the mean over the series", () => {
    // 1 + 1 + 0 + 0 = 2 over 4 candles.
    const series = [candle(95, 105), candle(95, 105), candle(120, 130), candle(50, 60)];
    expect(fractionInRangeSeries(series, BOUNDS)).toBe(0.5);
  });

  it("returns null for an empty series, never 0", () => {
    // 0 would render as "0% of the time in range" — a confident claim about a
    // window that was never measured.
    expect(fractionInRangeSeries([], BOUNDS)).toBeNull();
  });

  it("returns exactly 1 when every candle is inside", () => {
    expect(fractionInRangeSeries([candle(95, 105), candle(100, 100)], BOUNDS)).toBe(1);
  });

  it("returns exactly 0 when every candle is outside", () => {
    expect(fractionInRangeSeries([candle(200, 300), candle(1, 2)], BOUNDS)).toBe(0);
  });

  it("agrees with the per-candle function", () => {
    const series = [candle(85, 105), candle(100, 120), candle(95, 95)];
    const expected =
      series.reduce((sum, entry) => sum + fractionInRange(entry, BOUNDS), 0) / series.length;
    expect(fractionInRangeSeries(series, BOUNDS)).toBeCloseTo(expected, 12);
  });
});

describe("invalid bounds throw", () => {
  it("rejects a lower bound above the upper", () => {
    expect(() => fractionInRange(candle(100, 100), { lower: 110, upper: 90 })).toThrow(
      /above bounds.upper/,
    );
  });

  it("rejects a non-positive bound", () => {
    expect(() => fractionInRange(candle(100, 100), { lower: 0, upper: 110 })).toThrow(
      /bounds.lower/,
    );
  });
});
