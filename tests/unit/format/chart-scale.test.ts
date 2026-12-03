import { describe, it, expect } from "vitest";

import { niceStep, niceTickStep, niceTicks, scaleOf } from "../../../core/format/chart-scale.js";

/**
 * Where a dot lands is a claim, and the claim is arithmetic.
 *
 * Every chart in this product says something with geometry — "the curve flattens
 * here", "the fifth percentile sits there" — so a scale that mapped values wrongly
 * would move the claim while leaving the numbers beside it correct. These tests pin
 * the mapping, the inversion, the degenerate cases, and the tick selection, because
 * a wrong tick is a reader dividing by 247.3 in their head.
 */

describe("scaleOf", () => {
  it("maps the domain ends onto the range ends", () => {
    const scale = scaleOf({ min: 0, max: 100 }, { min: 72, max: 736 });

    expect(scale.at(0)).toBe(72);
    expect(scale.at(100)).toBe(736);
    expect(scale.at(50)).toBe(404);
  });

  it("maps proportionally inside the domain", () => {
    const scale = scaleOf({ min: -100, max: 100 }, { min: 0, max: 1000 });

    expect(scale.at(-50)).toBe(250);
    expect(scale.at(0)).toBe(500);
  });

  it("supports a backwards range, which is how an SVG y-axis is built", () => {
    // Screen coordinates grow downward and values grow upward, so the y scale is
    // handed `{ min: bottom, max: top }`. The inversion is the caller's decision.
    const scale = scaleOf({ min: 0, max: 10 }, { min: 300, max: 20 });

    expect(scale.at(0)).toBe(300);
    expect(scale.at(10)).toBe(20);
    expect(scale.at(5)).toBe(160);
  });

  it("inverts its own mapping", () => {
    const scale = scaleOf({ min: 1, max: 99 }, { min: 72, max: 736 });

    for (const value of [1, 17.5, 50, 98.999, 99]) {
      expect(scale.invert(scale.at(value))).toBeCloseTo(value, 9);
    }
  });

  it("draws a single value in the middle rather than dividing by zero", () => {
    const scale = scaleOf({ min: 7, max: 7 }, { min: 0, max: 100 });

    expect(scale.at(7)).toBe(50);
    expect(Number.isFinite(scale.at(0))).toBe(true);
  });

  it("returns the domain minimum from a degenerate range", () => {
    const scale = scaleOf({ min: 3, max: 9 }, { min: 5, max: 5 });

    expect(scale.invert(5)).toBe(3);
  });

  it("refuses a non-finite domain", () => {
    expect(() => scaleOf({ min: Number.NaN, max: 1 }, { min: 0, max: 1 })).toThrow(RangeError);
    expect(() => scaleOf({ min: 0, max: Number.POSITIVE_INFINITY }, { min: 0, max: 1 })).toThrow(
      RangeError,
    );
  });
});

describe("niceStep", () => {
  it("snaps to 1, 2, 5 or 10 times a power of ten", () => {
    expect(niceStep(1)).toBe(1);
    expect(niceStep(1.3)).toBe(2);
    expect(niceStep(2)).toBe(2);
    expect(niceStep(2.1)).toBe(5);
    expect(niceStep(5)).toBe(5);
    expect(niceStep(6)).toBe(10);
  });

  it("works below one and above a thousand", () => {
    expect(niceStep(0.03)).toBeCloseTo(0.05, 12);
    expect(niceStep(0.011)).toBeCloseTo(0.02, 12);
    expect(niceStep(3000)).toBe(5000);
  });

  it("refuses a zero or negative step, which would loop forever", () => {
    expect(() => niceStep(0)).toThrow(RangeError);
    expect(() => niceStep(-1)).toThrow(RangeError);
    expect(() => niceStep(Number.NaN)).toThrow(RangeError);
  });
});

describe("niceTickStep", () => {
  it("picks the step that fills a $1,073 span with readable labels", () => {
    // The measured curve's value domain is -$81 to $992. A `$500` step leaves two
    // labels and no reference point in the top half of the plot.
    expect(niceTickStep(-80.91, 991.97, 5)).toBe(200);
  });

  it("rounds to whichever candidate lands closest to the requested count", () => {
    // `$1,200` over four ticks shares `$300`; the candidates are `$200` (six labels)
    // and `$500` (three). Neither is four, and `$500` is one away against two.
    expect(niceTickStep(0, 1200, 4)).toBe(500);
  });

  it("does not overshoot the count on a narrow domain", () => {
    // Snapping the raw share to the nearest candidate gives an eleven-label axis
    // here. The count is what the axis needs, so six wins.
    expect(niceTicks(1.01, 1.02, 8).length).toBeLessThan(8);
  });

  it("refuses a zero-width span", () => {
    expect(() => niceTickStep(5, 5, 4)).toThrow(RangeError);
  });
});

describe("niceTicks", () => {
  it("produces round labels a reader can compare against the line", () => {
    // The rejected alternative is `[0, 247.3, 494.6, 741.9, 989.2]`: arithmetically
    // correct and impossible to read.
    expect(niceTicks(0, 1000, 5)).toEqual([0, 200, 400, 600, 800, 1000]);
  });

  it("keeps every tick inside the domain", () => {
    const ticks = niceTicks(-97.22, 989.25, 5);

    for (const tick of ticks) {
      expect(tick).toBeGreaterThanOrEqual(-97.22);
      expect(tick).toBeLessThanOrEqual(989.25);
    }
  });

  it("does not widen the domain to meet a tick", () => {
    // A widened domain would draw the data smaller than the axis says it is.
    const ticks = niceTicks(1, 99, 6);

    expect(ticks[0]).toBeGreaterThanOrEqual(1);
    expect(ticks[ticks.length - 1]).toBeLessThanOrEqual(99);
  });

  it("has no floating-point noise on fractional steps", () => {
    const ticks = niceTicks(-0.15, 0.4, 5);

    for (const tick of ticks) {
      expect(String(tick)).not.toMatch(/\d{10,}/);
    }
  });

  it("returns the single value when the domain is a point", () => {
    expect(niceTicks(4, 4, 5)).toEqual([4]);
  });

  it("fills the top half of a measured curve, which rounding up did not", () => {
    // The real domain of the costs-excluded sweep on the committed snapshot. With a
    // `$500` step the axis read `$0` and `$500` and the data ran to `$992`, so the
    // reader had no reference point above the midpoint of the chart.
    const ticks = niceTicks(-80.91, 991.97, 5);

    expect(ticks).toEqual([0, 200, 400, 600, 800]);
    expect(ticks.length).toBeGreaterThanOrEqual(4);
  });

  it("can return fewer ticks than requested on a narrow domain", () => {
    // Not an error: the chart still has an axis line and a data range.
    const ticks = niceTicks(1.01, 1.02, 8);

    expect(ticks.length).toBeLessThan(8);
    expect(ticks.length).toBeGreaterThan(0);
  });

  it("refuses a reversed domain and a non-positive target", () => {
    expect(() => niceTicks(10, 1, 5)).toThrow(RangeError);
    expect(() => niceTicks(0, 1, 0)).toThrow(RangeError);
    expect(() => niceTicks(0, 1, 2.5)).toThrow(RangeError);
  });
});
