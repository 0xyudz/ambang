import { describe, it, expect } from "vitest";

import {
  ANNOTATION_ROW,
  AXIS_NAME_ROW,
  CHART_HEIGHT,
  CHART_WIDTH,
  PLOT,
  linePath,
  pointerToViewBoxX,
  xScaleOf,
  yScaleOf,
} from "../../../../app/src/components/charts/chart-geometry.js";

/**
 * The geometry module is where "up" becomes "down" and where a pointer becomes a
 * coordinate. Both are places a chart can be wrong while every number beside it is
 * right, so both are pinned here.
 */

describe("the drawing area", () => {
  it("keeps the plot inside the viewBox, with room for labels", () => {
    expect(PLOT.left).toBeGreaterThan(0);
    expect(PLOT.top).toBeGreaterThan(0);
    expect(PLOT.right).toBeLessThan(CHART_WIDTH);
    expect(PLOT.bottom).toBeLessThan(CHART_HEIGHT);
  });

  it("is a fixed coordinate space, so nothing measures the DOM", () => {
    // A viewBox is resolution-independent by construction; these constants exist so
    // the geometry can be asserted without a browser.
    expect(CHART_WIDTH).toBe(760);
    expect(CHART_HEIGHT).toBe(360);
  });

  it("leaves room above the plot for two rows of text, not one", () => {
    // The value axis's name and a chart's own annotations (the histogram's
    // `p5 -$83.30`, the line chart's guide label) both live above the plot. At a
    // 20-unit margin they shared a baseline and the axis name printed straight
    // through the first marker label on the rolling screen.
    expect(ANNOTATION_ROW).toBeLessThan(PLOT.top);
    expect(AXIS_NAME_ROW).toBeLessThan(ANNOTATION_ROW);
    expect(ANNOTATION_ROW - AXIS_NAME_ROW).toBeGreaterThanOrEqual(12);
    expect(AXIS_NAME_ROW).toBeGreaterThan(0);
  });
});

describe("xScaleOf", () => {
  it("puts the domain minimum at the left edge of the plot", () => {
    const scale = xScaleOf({ min: 1, max: 99 });

    expect(scale.at(1)).toBe(PLOT.left);
    expect(scale.at(99)).toBe(PLOT.right);
  });
});

describe("yScaleOf", () => {
  it("inverts the axis, because screen coordinates grow downward", () => {
    const scale = yScaleOf({ min: -100, max: 100 });

    expect(scale.at(-100)).toBe(PLOT.bottom);
    expect(scale.at(100)).toBe(PLOT.top);
  });

  it("puts a larger value higher on the screen, not lower", () => {
    const scale = yScaleOf({ min: 0, max: 1000 });

    expect(scale.at(900)).toBeLessThan(scale.at(100));
  });
});

describe("linePath", () => {
  it("starts with a move and continues with lines", () => {
    expect(
      linePath([
        { x: 0, y: 10 },
        { x: 5, y: 20 },
      ]),
    ).toBe("M0,10 L5,20");
  });

  it("rounds to two decimals, which is finer than a pixel in a 760-unit viewBox", () => {
    expect(linePath([{ x: 1.23456, y: 9.87654 }])).toBe("M1.23,9.88");
  });

  it("skips a non-finite point rather than emitting NaN into the path", () => {
    // One NaN makes the browser drop the whole `<path>`, leaving a chart with axes
    // and no data — a failure that looks like "no measurements" rather than a bug.
    const path = linePath([
      { x: 0, y: 0 },
      { x: Number.NaN, y: 5 },
      { x: 10, y: 10 },
    ]);

    expect(path).toBe("M0,0 L10,10");
    expect(path).not.toContain("NaN");
  });

  it("returns an empty path when nothing is finite", () => {
    expect(linePath([{ x: Number.NaN, y: Number.NaN }])).toBe("");
    expect(linePath([])).toBe("");
  });
});

describe("pointerToViewBoxX", () => {
  const box = { left: 100, width: 760 };

  it("clamps the element's left edge to the plot's left edge", () => {
    // The function answers a *plot* coordinate, not a viewBox coordinate: a pointer
    // at the very edge of the element is outside the drawing area, where the margin
    // holds the axis labels.
    expect(pointerToViewBoxX(100, box)).toBe(PLOT.left);
  });

  it("scales a client coordinate into viewBox units", () => {
    // Half way across a 760-wide box that starts at 100 is viewBox x 380, which is
    // inside the plot and therefore passed through untouched.
    expect(pointerToViewBoxX(480, box)).toBe(380);
  });

  it("clamps to the plot, so a pointer outside the frame cannot place the guide there", () => {
    expect(pointerToViewBoxX(-5000, box)).toBe(PLOT.left);
    expect(pointerToViewBoxX(5000, box)).toBe(PLOT.right);
  });

  it("answers the plot's left edge for a detached element instead of NaN", () => {
    // A chart inside a hidden container reports `width: 0` on the first paint.
    expect(pointerToViewBoxX(300, { left: 0, width: 0 })).toBe(PLOT.left);
  });
});
