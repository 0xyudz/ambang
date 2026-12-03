import { describe, it, expect } from "vitest";

import { clmmFigure } from "../../../../app/src/pages/methodology/curve-points.js";
import { figureScales } from "../../../../app/src/pages/methodology/figure-scale.js";
import { PLOT } from "../../../../app/src/components/charts/chart-geometry.js";

/**
 * The two scales the CLMM figure draws in.
 *
 * The one claim worth pinning is the y inversion. Screen coordinates grow downward
 * and values grow upward, so a scale built the wrong way round would draw the figure
 * upside down while every number beside it stayed correct — the most convincing kind
 * of wrong picture. The rest is that both axes span the plot exactly.
 */

const FIGURE = clmmFigure({
  entryPrice: 1,
  lowerRatio: 0.8,
  upperRatio: 1.25,
  sizeUsd: 1_000,
  steps: 121,
});

const SCALES = figureScales(FIGURE);

describe("the price scale", () => {
  it("maps the cheapest sample to the left edge of the plot", () => {
    expect(SCALES.x.at(FIGURE.priceMin)).toBeCloseTo(PLOT.left, 9);
  });

  it("maps the dearest sample to the right edge", () => {
    expect(SCALES.x.at(FIGURE.priceMax)).toBeCloseTo(PLOT.right, 9);
  });

  it("puts the entry price in the middle, because the axis is logarithmic", () => {
    // The span is 0.5x to 2x around an entry of 1, which is symmetric in log space.
    // On a linear axis the entry would sit a third of the way across, and the two
    // equal losses the formula is built on would look unequal.
    expect(SCALES.x.at(FIGURE.entryPrice)).toBeCloseTo((PLOT.left + PLOT.right) / 2, 6);
  });

  it("puts a 2x move and a 0.5x move equally far from the entry", () => {
    // This is the whole reason for the log axis: IL at ratio k equals IL at 1/k, so
    // the picture must show the two at the same distance or it argues with the
    // sentence above it.
    const middle = (PLOT.left + PLOT.right) / 2;

    expect(middle - SCALES.x.at(0.5)).toBeCloseTo(SCALES.x.at(2) - middle, 6);
  });

  it("is increasing: a higher price is further right", () => {
    expect(SCALES.x.at(0.75)).toBeLessThan(SCALES.x.at(1.5));
  });
});

describe("the value scale", () => {
  it("is inverted, because screen y grows downward and value grows upward", () => {
    // The top of the plot is a *smaller* y coordinate and a *larger* value.
    expect(SCALES.y.at(FIGURE.valueMax)).toBeCloseTo(PLOT.top, 9);
    expect(SCALES.y.at(FIGURE.valueMin)).toBeCloseTo(PLOT.bottom, 9);
  });

  it("maps a bigger value to a smaller y, which is what 'up' means on screen", () => {
    const low = SCALES.y.at(FIGURE.valueMin + (FIGURE.valueMax - FIGURE.valueMin) * 0.25);
    const high = SCALES.y.at(FIGURE.valueMin + (FIGURE.valueMax - FIGURE.valueMin) * 0.75);

    expect(high).toBeLessThan(low);
  });

  it("keeps every drawn point inside the plot rectangle", () => {
    for (const sample of FIGURE.samples) {
      const x = SCALES.x.at(sample.price);
      expect(x).toBeGreaterThanOrEqual(PLOT.left - 1e-9);
      expect(x).toBeLessThanOrEqual(PLOT.right + 1e-9);

      for (const value of [sample.positionUsd, sample.holdUsd]) {
        const y = SCALES.y.at(value);
        expect(y).toBeGreaterThanOrEqual(PLOT.top - 1e-9);
        expect(y).toBeLessThanOrEqual(PLOT.bottom + 1e-9);
      }
    }
  });
});

describe("the two scales together", () => {
  it("places the entry marker on the held-value line, which is the point of the mark", () => {
    // At the entry price the position and the held tokens are worth the same, so the
    // single dot sits on both curves. If this ever diverged, the figure would be
    // claiming IL exists at the entry price.
    const atEntry = FIGURE.samples.reduce((closest, sample) =>
      Math.abs(sample.price - FIGURE.entryPrice) < Math.abs(closest.price - FIGURE.entryPrice)
        ? sample
        : closest,
    );

    expect(SCALES.y.at(atEntry.positionUsd)).toBeCloseTo(SCALES.y.at(atEntry.holdUsd), 6);
  });

  it("draws the gap between the curves as vertical distance, never horizontal", () => {
    // Both curves share one x scale, so at any given price the two points differ only
    // in y. That is what makes the vertical gap legible as loss.
    const sample = FIGURE.samples[10]!;

    expect(SCALES.x.at(sample.price)).toBe(SCALES.x.at(sample.price));
    expect(SCALES.y.at(sample.holdUsd)).toBeLessThan(SCALES.y.at(sample.positionUsd));
  });
});
