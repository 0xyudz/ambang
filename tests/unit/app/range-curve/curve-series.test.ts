import { describe, it, expect } from "vitest";

import {
  COSTS_OFF_COLOUR,
  COSTS_OFF_DASH,
  COSTS_ON_COLOUR,
  COSTS_ON_DASH,
  curveChart,
} from "../../../../app/src/pages/range-curve/curve-series.js";
import type { CurvePoint } from "../../../../core/engine/curve/range-curve.js";
import type { Optimum } from "../../../../core/engine/curve/find-optimum.js";

/**
 * The chart's two series, and the three decisions inside them.
 *
 * The shared y-domain is the one that matters: it is what makes the vertical gap
 * between the curves — the cost of trading, which is the whole finding — drawn to
 * scale. Two independent domains would each fill the plot and the gap would be
 * meaningless.
 */

function point(widthPct: number, netUsd: number): CurvePoint {
  return { widthPct, netUsd, feeUsd: 0, ilUsd: 0, costUsd: 0 };
}

function curve(points: readonly CurvePoint[], skipped = 0) {
  return { points, skipped };
}

function optimum(widthPct: number, netUsd: number): Optimum {
  return { widthPct, netUsd, plateau: null };
}

describe("curveChart series", () => {
  const chart = curveChart({
    withoutCosts: curve([point(1, 100), point(50, 500), point(99, 900)]),
    withCosts: curve([point(1, 80), point(50, 480), point(99, 880)]),
    optimumWithoutCosts: optimum(99, 900),
    optimumWithCosts: optimum(99, 880),
  });

  it("draws costs-excluded first, because it is the baseline", () => {
    expect(chart.series.map((one) => one.id)).toEqual(["costs-off", "costs-on"]);
  });

  it("names each series in words rather than by colour", () => {
    expect(chart.series.map((one) => one.label)).toEqual(["Costs excluded", "Costs included"]);
  });

  it("gives the second series a dash pattern, so colour is not the only cue", () => {
    expect(chart.series[0]?.dash).toBe(COSTS_OFF_DASH);
    expect(chart.series[1]?.dash).toBe(COSTS_ON_DASH);
    expect(COSTS_OFF_DASH).not.toBe(COSTS_ON_DASH);
  });

  it("takes its colours from the design tokens", () => {
    expect(chart.series[0]?.colour).toBe(COSTS_OFF_COLOUR);
    expect(chart.series[1]?.colour).toBe(COSTS_ON_COLOUR);
    expect(COSTS_OFF_COLOUR).toMatch(/^var\(--/);
  });

  it("maps width to x and net to y, with no rescaling", () => {
    expect(chart.series[0]?.points).toEqual([
      { x: 1, y: 100 },
      { x: 50, y: 500 },
      { x: 99, y: 900 },
    ]);
  });
});

describe("the shared y-domain", () => {
  it("spans both curves, so the gap between them is drawn to scale", () => {
    // A per-curve domain would put costs-off at [-100, 900] and costs-on at
    // [-120, 880], making a $20 gap look like a $1,000 one.
    const chart = curveChart({
      withoutCosts: curve([point(1, 100), point(99, 900)]),
      withCosts: curve([point(1, -120), point(99, 880)]),
      optimumWithoutCosts: optimum(99, 900),
      optimumWithCosts: optimum(99, 880),
    });

    expect(chart.yDomain).toEqual({ min: -120, max: 900 });
  });

  it("spans the widths of both curves on x", () => {
    const chart = curveChart({
      withoutCosts: curve([point(1, 0), point(99, 10)]),
      withCosts: curve([point(2, 0), point(98, 10)]),
      optimumWithoutCosts: optimum(99, 10),
      optimumWithCosts: optimum(98, 10),
    });

    expect(chart.xDomain).toEqual({ min: 1, max: 99 });
  });

  it("widens a degenerate domain rather than handing the axis a point", () => {
    // A single value maps to the middle of the range, which leaves the axis with no
    // span to place ticks in. The unit of padding is about the axis, not the data.
    const chart = curveChart({
      withoutCosts: curve([point(50, 100)]),
      withCosts: curve([point(50, 100)]),
      optimumWithoutCosts: optimum(50, 100),
      optimumWithCosts: optimum(50, 100),
    });

    expect(chart.xDomain).toEqual({ min: 49, max: 51 });
    expect(chart.yDomain).toEqual({ min: 99, max: 101 });
  });

  it("falls back to a unit span when both sweeps are empty", () => {
    const chart = curveChart({
      withoutCosts: curve([]),
      withCosts: curve([]),
      optimumWithoutCosts: null,
      optimumWithCosts: null,
    });

    expect(chart.xDomain).toEqual({ min: 0, max: 1 });
    expect(chart.yDomain).toEqual({ min: 0, max: 1 });
  });
});

describe("the optimum markers", () => {
  it("names the series each dot belongs to", () => {
    // Looking the series up by colour would break the day two series share one.
    const chart = curveChart({
      withoutCosts: curve([point(1, 0), point(99, 900)]),
      withCosts: curve([point(1, 0), point(90, 880)]),
      optimumWithoutCosts: optimum(99, 900),
      optimumWithCosts: optimum(90, 880),
    });

    expect(chart.markers.map((one) => one.seriesId)).toEqual(["costs-off", "costs-on"]);
    expect(chart.markers.map((one) => one.x)).toEqual([99, 90]);
  });

  it("omits a marker for a curve with no optimum, rather than placing it at zero", () => {
    const chart = curveChart({
      withoutCosts: curve([point(1, 0), point(99, 900)]),
      withCosts: curve([]),
      optimumWithoutCosts: optimum(99, 900),
      optimumWithCosts: null,
    });

    expect(chart.markers).toHaveLength(1);
    expect(chart.markers[0]?.seriesId).toBe("costs-off");
  });
});

describe("the skipped count", () => {
  it("adds both sweeps, because the sentence states the total", () => {
    const chart = curveChart({
      withoutCosts: curve([point(1, 0)], 1),
      withCosts: curve([point(1, 0)], 2),
      optimumWithoutCosts: null,
      optimumWithCosts: null,
    });

    expect(chart.skipped).toBe(3);
  });

  it("is zero when every width was measured", () => {
    const chart = curveChart({
      withoutCosts: curve([point(1, 0)]),
      withCosts: curve([point(1, 0)]),
      optimumWithoutCosts: null,
      optimumWithCosts: null,
    });

    expect(chart.skipped).toBe(0);
  });
});
