import { describe, it, expect } from "vitest";

import { geometricTicks, logScaleOf } from "../../../core/format/log-scale.js";

/**
 * The logarithmic price axis.
 *
 * The claim this module exists to make is symmetry: impermanent loss at ratio `k`
 * equals IL at `1/k`, so the drawing must put those two prices the same distance from
 * the entry. On a linear axis a 2× move sits three times further from the entry than
 * a 0.5× move, and the figure would then argue against the formula printed above it.
 * That is the assertion worth pinning here.
 */

const DOMAIN = { min: 0.5, max: 2 } as const;
const RANGE = { min: 0, max: 300 } as const;

const SCALE = logScaleOf(DOMAIN, RANGE);

describe("logScaleOf", () => {
  it("maps the domain ends onto the range ends", () => {
    expect(SCALE.at(DOMAIN.min)).toBeCloseTo(RANGE.min, 9);
    expect(SCALE.at(DOMAIN.max)).toBeCloseTo(RANGE.max, 9);
  });

  it("puts the geometric midpoint in the middle of the range", () => {
    // sqrt(0.5 * 2) is 1, so a 0.5-2 domain is symmetric about 1 in log space.
    expect(SCALE.at(1)).toBeCloseTo((RANGE.min + RANGE.max) / 2, 9);
  });

  it("puts a 2x move and a 0.5x move equally far from the entry", () => {
    const middle = (RANGE.min + RANGE.max) / 2;

    expect(middle - SCALE.at(0.5)).toBeCloseTo(SCALE.at(2) - middle, 9);
    expect(SCALE.at(2) - SCALE.at(1)).toBeCloseTo(SCALE.at(1) - SCALE.at(0.5), 9);
  });

  it("is increasing", () => {
    expect(SCALE.at(0.75)).toBeLessThan(SCALE.at(1.5));
  });

  it("supports a backwards range, which is how an SVG y-axis is built", () => {
    const inverted = logScaleOf(DOMAIN, { min: 300, max: 0 });

    expect(inverted.at(DOMAIN.min)).toBeCloseTo(300, 9);
    expect(inverted.at(DOMAIN.max)).toBeCloseTo(0, 9);
  });

  it("inverts its own mapping", () => {
    for (const price of [0.5, 0.8, 1, 1.25, 2]) {
      expect(SCALE.invert(SCALE.at(price))).toBeCloseTo(price, 9);
    }
  });

  it("draws a single value in the middle rather than dividing by zero", () => {
    const degenerate = logScaleOf({ min: 1, max: 1 }, RANGE);

    expect(degenerate.at(1)).toBeCloseTo((RANGE.min + RANGE.max) / 2, 9);
    expect(degenerate.invert(150)).toBe(1);
  });

  it("refuses a zero or negative domain, where the logarithm is undefined", () => {
    expect(() => logScaleOf({ min: 0, max: 2 }, RANGE)).toThrow(/must be positive/);
    expect(() => logScaleOf({ min: -1, max: 2 }, RANGE)).toThrow(/must be positive/);
  });

  it("refuses a non-finite bound rather than drawing a NaN path", () => {
    expect(() => logScaleOf({ min: 0.5, max: Number.POSITIVE_INFINITY }, RANGE)).toThrow(
      /must be finite/,
    );
  });
});

describe("geometricTicks", () => {
  it("labels round prices: 1, 2 or 5 times a power of ten", () => {
    const ticks = geometricTicks(0.5, 2, 4);

    expect(ticks).toEqual([0.5, 1, 2]);
  });

  it("keeps every tick inside the domain", () => {
    for (const tick of geometricTicks(0.5, 2, 4)) {
      expect(tick).toBeGreaterThanOrEqual(0.5);
      expect(tick).toBeLessThanOrEqual(2);
    }
  });

  it("labels a wide span with a coarser set rather than a crowd", () => {
    // A 10-1000 domain holds 1,2,5 x every decade: ten candidates. Asking for four
    // must drop the 2x labels, not overrun the axis.
    const ticks = geometricTicks(10, 1_000, 4);

    expect(ticks.length).toBeLessThanOrEqual(4);
    expect(ticks).toContain(10);
    expect(ticks).toContain(1_000);
  });

  it("has no floating-point noise on fractional powers of ten", () => {
    for (const tick of geometricTicks(0.001, 10, 4)) {
      expect(Number(tick.toPrecision(6))).toBe(tick);
    }
  });

  it("returns the single value when the domain is a point", () => {
    expect(geometricTicks(1, 1, 4)).toEqual([1]);
  });

  it("returns nothing when the domain holds no round price", () => {
    // 1.1 to 1.2 contains no 1/2/5 multiple of a power of ten, and inventing one
    // would put a label on a value the domain does not cover.
    expect(geometricTicks(1.1, 1.2, 4)).toEqual([]);
  });

  it("refuses a reversed domain and a non-positive bound", () => {
    expect(() => geometricTicks(2, 0.5, 4)).toThrow(RangeError);
    expect(() => geometricTicks(0, 2, 4)).toThrow(/positive domain/);
  });

  it("refuses a non-positive target", () => {
    expect(() => geometricTicks(0.5, 2, 0)).toThrow(/target must be a positive integer/);
  });

  it("never repeats a tick, which would print one label twice", () => {
    const ticks = geometricTicks(0.1, 100, 10);

    expect(new Set(ticks).size).toBe(ticks.length);
  });
});
