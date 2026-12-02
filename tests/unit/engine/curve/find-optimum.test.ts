import { describe, it, expect } from "vitest";

import { findOptimum } from "../../../../core/engine/curve/find-optimum.js";
import type { CurvePoint } from "../../../../core/engine/curve/range-curve.js";

/**
 * `findOptimum` answers two questions at once: which width is best, and how much
 * of that answer is real. The plateau is the second half, and it is the half that
 * keeps the product honest — a single number implies a precision the model does
 * not have.
 *
 * The points here are synthetic on purpose. This file tests the selection
 * arithmetic, not the market; the real measured curve is asserted against the
 * committed snapshot in `range-curve.test.ts`.
 */

function point(widthPct: number, netUsd: number): CurvePoint {
  return { widthPct, netUsd, feeUsd: 0, ilUsd: 0, costUsd: 0 };
}

/** A curve from an array of net values, widths 1..n. */
function curve(values: readonly number[]): readonly CurvePoint[] {
  return values.map((netUsd, index) => point(index + 1, netUsd));
}

describe("empty and degenerate input", () => {
  it("returns null for an empty curve", () => {
    // Not a zero-valued optimum: there is no width to point at.
    expect(findOptimum([], 0.01)).toBeNull();
  });

  it("returns the single point of a one-point curve, with no plateau", () => {
    // A plateau needs two widths to span. One point cannot have one.
    const optimum = findOptimum([point(7, 42)], 0.5);

    expect(optimum).toEqual({ widthPct: 7, netUsd: 42, plateau: null });
  });
});

describe("picking the maximum", () => {
  it("returns the width with the highest netUsd", () => {
    const optimum = findOptimum(curve([1, 5, 9, 3, 2]), 0);

    expect(optimum!.widthPct).toBe(3);
    expect(optimum!.netUsd).toBe(9);
  });

  it("finds a maximum at the first point", () => {
    expect(findOptimum(curve([10, 9, 8]), 0)!.widthPct).toBe(1);
  });

  it("finds a maximum at the last point", () => {
    expect(findOptimum(curve([1, 2, 3]), 0)!.widthPct).toBe(3);
  });

  it("handles negative nets, which are real on tight ranges", () => {
    // A curve entirely below zero still has a best width.
    const optimum = findOptimum(curve([-50, -20, -30]), 0);

    expect(optimum!.widthPct).toBe(2);
    expect(optimum!.netUsd).toBe(-20);
  });

  it("picks the first of several equal maxima, deterministically", () => {
    // Two equal peaks must not make the answer depend on iteration order.
    expect(findOptimum(curve([5, 9, 1, 9, 2]), 0)!.widthPct).toBe(2);
  });

  it("does not mutate the points it was given", () => {
    const points = curve([1, 3, 2]);
    findOptimum(points, 0.01);

    expect(points.map((entry) => entry.netUsd)).toEqual([1, 3, 2]);
  });
});

describe("plateau detection", () => {
  it("returns null for a single sharp peak", () => {
    // Neighbours are far outside a 1% band, so the model really can tell this
    // width from the others.
    const optimum = findOptimum(curve([1, 2, 100, 2, 1]), 0.01);

    expect(optimum!.widthPct).toBe(3);
    expect(optimum!.plateau).toBeNull();
  });

  it("returns a plateau when neighbours are within tolerance", () => {
    // 100, 99.5 and 99 are all within 1% of 100, so widths 2..4 are one plateau.
    const optimum = findOptimum(curve([1, 99, 100, 99.5, 1]), 0.01);

    expect(optimum!.plateau).toEqual({ from: 2, to: 4 });
  });

  it("spans the whole curve when every value is equal", () => {
    const optimum = findOptimum(curve([7, 7, 7, 7]), 0.01);

    expect(optimum!.plateau).toEqual({ from: 1, to: 4 });
  });

  it("spans the whole curve when every value is zero", () => {
    // `tolerance * 0` is 0, so equality is exact. A flat zero curve is still a
    // plateau — every width is equally good (and equally bad).
    const optimum = findOptimum(curve([0, 0, 0]), 0.01);

    expect(optimum!.plateau).toEqual({ from: 1, to: 3 });
  });

  it("stops the plateau at the first point outside the band", () => {
    // The peak is the first maximum (index 0, value 100). Expanding right, index 1
    // is within the 1% band but index 2 (98) is 2 away — outside it — so the run
    // ends at width 2. The equal maxima further along do not join, because a
    // plateau is a contiguous run and index 2 breaks it.
    const optimum = findOptimum(curve([100, 100, 98, 100, 100]), 0.01);

    expect(optimum!.widthPct).toBe(1);
    expect(optimum!.plateau).toEqual({ from: 1, to: 2 });
  });

  it("expands on both sides of the peak", () => {
    const optimum = findOptimum(curve([1, 99, 100, 99, 1]), 0.01);

    expect(optimum!.plateau).toEqual({ from: 2, to: 4 });
  });

  it("is contiguous only: a point inside the band past a gap does not join", () => {
    // Index 3 is equal to the peak and index 4 is within the band, but index 2
    // (value 1) sits between them and is far outside. A plateau that reached from
    // 2 to 5 would claim width 4 is indistinguishable from the peak, when width 4
    // is 100x worse than its neighbours.
    const optimum = findOptimum(curve([99, 100, 1, 100, 99]), 0.01);

    expect(optimum!.widthPct).toBe(2);
    expect(optimum!.plateau).toEqual({ from: 1, to: 2 });
  });
});

describe("the tolerance is relative, not absolute", () => {
  it("does not change the plateau when every value is doubled", () => {
    // The property that separates a relative tolerance from an absolute one. With
    // an absolute tolerance this test fails: a band of 1 around 100 becomes a band
    // of 1 around 200, which is half as wide.
    const base = [1, 99, 100, 99.5, 1];
    const doubled = base.map((value) => value * 2);

    expect(findOptimum(curve(base), 0.01)!.plateau).toEqual(
      findOptimum(curve(doubled), 0.01)!.plateau,
    );
  });

  it("does not change the plateau when the values are scaled by 1000", () => {
    const base = [1, 99, 100, 99.5, 1];
    const scaled = base.map((value) => value * 1000);

    expect(findOptimum(curve(base), 0.01)!.plateau).toEqual(
      findOptimum(curve(scaled), 0.01)!.plateau,
    );
  });

  it("rejects an absolute reading directly", () => {
    // Values around 10,000 with a spread of 90: that is 0.9%, inside a relative
    // 1% band. An absolute 1% tolerance would treat 90 as far outside.
    const optimum = findOptimum(curve([10_000, 9_910, 9_990]), 0.01);

    expect(optimum!.plateau).toEqual({ from: 1, to: 3 });
  });

  it("narrows the plateau as the tolerance tightens", () => {
    // Peak is 100 at index 0. At 5% everything down to 95 qualifies; at 0.5% only
    // 100 and 99.5 do, so the run is 1..2.
    const points = curve([100, 99.5, 99, 98, 97]);
    const wide = findOptimum(points, 0.05)!.plateau;
    const narrow = findOptimum(points, 0.005)!.plateau;

    expect(wide).toEqual({ from: 1, to: 5 });
    expect(narrow).toEqual({ from: 1, to: 2 });
  });
});

describe("a hole in the curve ends the plateau", () => {
  it("does not span a width that was never measured", () => {
    // Widths 1, 2, 4, 5 with 3 skipped by the sweep. Values 1 and 2 are adjacent;
    // 2 and 4 are not. Reporting { from: 1, to: 5 } would claim width 3 is within
    // tolerance of the peak, which is a claim about a measurement that does not
    // exist.
    const points: readonly CurvePoint[] = [point(1, 100), point(2, 100), point(4, 100), point(5, 100)];
    const optimum = findOptimum(points, 0.01);

    expect(optimum!.plateau).toEqual({ from: 1, to: 2 });
  });

  it("still finds the maximum across a hole", () => {
    const points: readonly CurvePoint[] = [point(1, 5), point(2, 9), point(4, 7)];

    expect(findOptimum(points, 0.01)!.widthPct).toBe(2);
  });
});

describe("guards", () => {
  it("throws on a negative tolerance, which has no meaning", () => {
    expect(() => findOptimum(curve([1, 2, 3]), -0.01)).toThrow(/plateauTolerance/);
  });

  it("throws on NaN rather than returning a silent null plateau", () => {
    expect(() => findOptimum(curve([1, 2, 3]), Number.NaN)).toThrow(/plateauTolerance/);
  });

  it("throws on Infinity, which would make every point a plateau", () => {
    expect(() => findOptimum(curve([1, 2, 3]), Number.POSITIVE_INFINITY)).toThrow(
      /plateauTolerance/,
    );
  });

  it("accepts a tolerance of zero, meaning exact equality", () => {
    expect(() => findOptimum(curve([1, 2, 3]), 0)).not.toThrow();
  });
});
