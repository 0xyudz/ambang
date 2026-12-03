import { describe, it, expect } from "vitest";

import { curveReadout, netAtWidth } from "../../../../app/src/pages/range-curve/curve-readout.js";
import type { CurvePoint } from "../../../../core/engine/curve/range-curve.js";

/**
 * The readout under the chart, matched by width rather than by array position.
 *
 * The two sweeps are separate calls and each counts its own skips. On the committed
 * snapshots both skip exactly one width, so the arrays happen to line up — which is
 * a coincidence of the data, not a property of the function. These tests make the
 * arrays disagree on purpose, because the first time they skip different widths,
 * index matching would report the costs-included net for a different width than the
 * one the readout names.
 */

function point(widthPct: number, netUsd: number): CurvePoint {
  return { widthPct, netUsd, feeUsd: 0, ilUsd: 0, costUsd: 0 };
}

describe("curveReadout", () => {
  it("names the width and both nets, and what costs take", () => {
    const text = curveReadout({
      index: 1,
      withoutCosts: [point(1, -100), point(50, 900)],
      withCosts: [point(1, -120), point(50, 880)],
    });

    expect(text).toBe(
      "±50%: +$900.00 net with costs excluded, +$880.00 with costs included. Costs take $20.00.",
    );
  });

  it("matches the two curves by width, not by index", () => {
    // The costs-included sweep skipped ±50%, so its second element is ±60%. Index
    // matching would report ±60%'s net under the ±50% label.
    const text = curveReadout({
      index: 1,
      withoutCosts: [point(1, -100), point(50, 900)],
      withCosts: [point(1, -120), point(60, 850)],
    });

    expect(text).toContain("±50%");
    expect(text).toContain("+$900.00 net with costs excluded");
    expect(text).not.toContain("+$850.00");
    expect(text).toContain("no costs-included measurement");
  });

  it("states an absent point rather than reporting zero", () => {
    const text = curveReadout({ index: 9, withoutCosts: [point(1, 0)], withCosts: [] });

    expect(text).toBe("No measured width at this position.");
  });

  it("reports a negative net with its sign, so a loss cannot read as a gain", () => {
    const text = curveReadout({
      index: 0,
      withoutCosts: [point(1, -80.91)],
      withCosts: [point(1, -97.22)],
    });

    expect(text).toContain("-$80.91");
    expect(text).toContain("-$97.22");
  });

  it("prints the measured Raydium figures exactly", () => {
    // The numbers the committed snapshot actually produces at ±1% and ±51%.
    expect(
      curveReadout({
        index: 0,
        withoutCosts: [point(1, -80.91)],
        withCosts: [point(1, -97.22)],
      }),
    ).toBe("±1%: -$80.91 net with costs excluded, -$97.22 with costs included. Costs take $16.31.");
  });
});

describe("netAtWidth", () => {
  const points = [point(1, 10), point(2, 20), point(3, 30)];

  it("finds the point at the exact width", () => {
    expect(netAtWidth(points, 2)).toEqual(point(2, 20));
  });

  it("returns null for a width the sweep did not measure", () => {
    // Reporting the nearest step's number would be reporting a different width than
    // the one the slider is showing.
    expect(netAtWidth(points, 2.5)).toBeNull();
  });

  it("returns null for an empty sweep", () => {
    expect(netAtWidth([], 1)).toBeNull();
  });
});
