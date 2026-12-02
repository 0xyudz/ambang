import { describe, it, expect } from "vitest";

import { computeBounds } from "../../../../core/engine/range/bounds.js";

/**
 * Bounds are the input to every in/out decision in the product, so the exact
 * numbers matter more here than elsewhere.
 *
 * The contract's examples (`{90, 110}` and `{1, 199}`) are only reproduced
 * exactly by the delta form `spot ± spot * widthPct / 100`. The obvious form
 * `spot * (1 ± widthPct / 100)` misses them: it gives `110.00000000000001` and
 * `1.0000000000000009`. The last test in this file pins that difference, because
 * a bound one ulp too high makes a candle that touched the edge read as outside.
 */

describe("the contract's worked examples", () => {
  it("spot 100, width 10 gives exactly 90 and 110", () => {
    expect(computeBounds(100, 10)).toEqual({ lower: 90, upper: 110 });
  });

  it("width 1 gives exactly 99 and 101", () => {
    expect(computeBounds(100, 1)).toEqual({ lower: 99, upper: 101 });
  });

  it("width 99 gives exactly 1 and 199", () => {
    // The contract says {1, 199}; the delta form produces exactly that.
    expect(computeBounds(100, 99)).toEqual({ lower: 1, upper: 199 });
  });
});

describe("widthPct is a half-width", () => {
  it("10 means 20% total span", () => {
    const bounds = computeBounds(100, 10);
    expect(bounds.upper - bounds.lower).toBe(20);
  });

  it("scales with spot, not with a fixed absolute amount", () => {
    expect(computeBounds(50_000, 10)).toEqual({ lower: 45_000, upper: 55_000 });
  });
});

describe("symmetry around spot", () => {
  it("keeps the midpoint at spot for every valid width", () => {
    for (let width = 1; width < 100; width += 1) {
      const bounds = computeBounds(100, width);
      expect((bounds.lower + bounds.upper) / 2).toBe(100);
    }
  });

  it("keeps equal distances from spot", () => {
    for (const spot of [1, 7, 100, 12_345.67, 1_000_000]) {
      const bounds = computeBounds(spot, 25);
      expect(spot - bounds.lower).toBeCloseTo(bounds.upper - spot, 9);
    }
  });
});

describe("exactness — the reason for the delta form", () => {
  it("produces no last-place drift for any integer width", () => {
    // 44 of the 99 valid widths drift under the naive form. A bound that is one
    // ulp high turns a candle that touched the edge into an exit.
    for (let width = 1; width < 100; width += 1) {
      const { lower, upper } = computeBounds(100, width);
      expect(lower).toBe(100 - width);
      expect(upper).toBe(100 + width);
    }
  });

  it("does not drift at the width the contract calls out", () => {
    // The naive form gives upper = 110.00000000000001 here.
    expect(computeBounds(100, 10).upper).toBe(110);
    expect(computeBounds(100, 10).upper).not.toBe(110.00000000000001);
  });
});

describe("invalid input throws", () => {
  it("rejects widthPct = 100, which would put lower at zero", () => {
    expect(() => computeBounds(100, 100)).toThrow(/below 100/);
  });

  it("rejects widthPct above 100", () => {
    expect(() => computeBounds(100, 150)).toThrow(RangeError);
  });

  it("rejects widthPct = 0", () => {
    expect(() => computeBounds(100, 0)).toThrow(/widthPct/);
  });

  it("rejects a negative widthPct", () => {
    expect(() => computeBounds(100, -10)).toThrow(/widthPct/);
  });

  it("rejects spot = 0", () => {
    expect(() => computeBounds(0, 10)).toThrow(/spot/);
  });

  it("rejects a negative spot", () => {
    expect(() => computeBounds(-100, 10)).toThrow(/spot/);
  });

  it("rejects NaN and Infinity", () => {
    expect(() => computeBounds(Number.NaN, 10)).toThrow(RangeError);
    expect(() => computeBounds(100, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("the bounds it produces are usable by the other range functions", () => {
  it("always has lower < upper", () => {
    for (let width = 1; width < 100; width += 1) {
      const bounds = computeBounds(100, width);
      expect(bounds.lower).toBeLessThan(bounds.upper);
    }
  });

  it("always keeps the lower bound positive", () => {
    for (let width = 1; width < 100; width += 1) {
      expect(computeBounds(100, width).lower).toBeGreaterThan(0);
    }
  });
});
