import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { computeRangeCurve } from "../../../../core/engine/curve/range-curve.js";
import { findOptimum } from "../../../../core/engine/curve/find-optimum.js";
import type { CurvePoint } from "../../../../core/engine/curve/range-curve.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/**
 * The curve is the product's headline feature, and on this data its real shape is
 * **monotone** — not the interior optimum the brief expects.
 *
 * These tests lock the measured shape rather than the hoped-for one. If a future
 * change to the fee model introduces a width-dependent share term, the monotone
 * assertions fail and whoever made the change has to come here and update the
 * documented reason. That is the point: the finding is load-bearing, so it is
 * pinned by a test and not only by a comment.
 *
 * The fixture is the committed Raydium snapshot, unmodified. No synthetic prices
 * anywhere in this file.
 */

const CONFIG = JSON.parse(
  readFileSync(new URL("../../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const SNAPSHOT = JSON.parse(
  readFileSync(
    new URL(
      "../../../../data/snapshots/3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv/2026-12-02.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as { readonly pool: Parameters<typeof computeRangeCurve>[0]["pool"]; readonly series: { readonly day: Parameters<typeof computeRangeCurve>[0]["candles"] } };

const PARAMS: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 90,
  model: "clmm",
  includeCosts: true,
  gasUsd: 0.02,
  swappedFraction: 0.5,
  feeTier: 0.003,
};

function curveInput(overrides: Partial<SimParams> = {}) {
  return {
    pool: SNAPSHOT.pool,
    candles: SNAPSHOT.series.day,
    params: { ...PARAMS, ...overrides },
    config: CONFIG,
    now: "2026-12-03T00:00:00Z",
    resultId: "curve-test",
  };
}

const WITH_COSTS = computeRangeCurve(curveInput());
const NO_COSTS = computeRangeCurve(curveInput({ includeCosts: false }));

describe("sweep shape", () => {
  it("covers every configured width except the one the engine refuses", () => {
    // 1..100 in steps of 1 is 100 widths. Width 100 is rejected by computeBounds
    // (a 100% half-width puts the lower bound at zero), so 99 points remain and
    // exactly one is counted as skipped. The skip is visible in the count, never
    // silently absorbed.
    expect(WITH_COSTS.points).toHaveLength(99);
    expect(WITH_COSTS.skipped).toBe(1);
  });

  it("starts at the configured minimum and ends one step below the maximum", () => {
    expect(WITH_COSTS.points[0]!.widthPct).toBe(CONFIG.curve.minWidthPct);
    expect(WITH_COSTS.points.at(-1)!.widthPct).toBe(CONFIG.curve.maxWidthPct - CONFIG.curve.stepPct);
  });

  it("returns points in ascending width order", () => {
    for (let index = 1; index < WITH_COSTS.points.length; index += 1) {
      expect(WITH_COSTS.points[index]!.widthPct).toBeGreaterThan(
        WITH_COSTS.points[index - 1]!.widthPct,
      );
    }
  });

  it("builds the curve from the engine, so a point matches a direct simulation", () => {
    // The curve must not be a second implementation. Width 10 on this snapshot is
    // the measured case: net 450.535312, fee 624.162527, IL -162.751207.
    const atTen = WITH_COSTS.points.find((point) => point.widthPct === 10)!;

    expect(atTen.netUsd).toBeCloseTo(450.535312, 6);
    expect(atTen.feeUsd).toBeCloseTo(624.162527, 6);
    expect(atTen.ilUsd).toBeCloseTo(-162.751207, 6);
  });

  it("reports costUsd as the sum of the three cost terms", () => {
    const atTen = WITH_COSTS.points.find((point) => point.widthPct === 10)!;

    // entry 2.27 + exit 2.27 + three rebalances at 2.11 each.
    expect(atTen.costUsd).toBeCloseTo(10.876008, 6);
  });
});

describe("the measured shape is monotone, and the brief's interior optimum does not appear", () => {
  it("never decreases netUsd as the range widens", () => {
    // 0 violations at 1% steps on the committed snapshot. This is the finding the
    // whole session is about; if it ever fails, the fee model changed.
    const violations = WITH_COSTS.points.filter(
      (point, index) =>
        index > 0 && point.netUsd < WITH_COSTS.points[index - 1]!.netUsd - 1e-9,
    );

    expect(violations).toEqual([]);
  });

  it("puts the optimum at the widest width, not in the interior", () => {
    // The brief (03-engine.md section 8) expects the optimum to sit inside the
    // sweep. It does not. See the module comment in range-curve.ts for the reason:
    // `shareOfPool` has no width term, and `fractionInRange` can only rise with
    // width, so width has exactly one effect and it always helps.
    const optimum = findOptimum(WITH_COSTS.points, CONFIG.curve.plateauTolerance);

    expect(optimum).not.toBeNull();
    expect(optimum!.widthPct).toBe(99);
    expect(optimum!.widthPct).toBeGreaterThan(CONFIG.curve.minWidthPct);
  });

  it("does not shift the optimum when costs are added", () => {
    // The demo moment the brief was designed around — "adding costs moves the
    // optimum outward" — cannot happen on a monotone curve. Both optima sit at
    // the same width; only the level differs. Asserting the equality makes the
    // absent shift explicit rather than leaving it unstated.
    const withCosts = findOptimum(WITH_COSTS.points, CONFIG.curve.plateauTolerance)!;
    const withoutCosts = findOptimum(NO_COSTS.points, CONFIG.curve.plateauTolerance)!;

    expect(withCosts.widthPct).toBe(withoutCosts.widthPct);
    expect(withCosts.netUsd).toBeLessThan(withoutCosts.netUsd);
  });

  it("separates the two curves by exactly the cost of the position", () => {
    // 1195.320150 - 1192.601148 = 2.719002, the entry+exit cost at that width.
    const withCosts = WITH_COSTS.points.at(-1)!;
    const withoutCosts = NO_COSTS.points.at(-1)!;

    expect(withoutCosts.netUsd - withCosts.netUsd).toBeCloseTo(2.719002, 6);
    expect(withCosts.feeUsd).toBeCloseTo(withoutCosts.feeUsd, 10);
  });

  it("saturates the fee at width 38, because the price is in range every day by then", () => {
    // A plateau in the fee is real and useful: past this width, extra room buys
    // nothing. It is the one honest reading of the curve.
    //
    // The boundary is pinned exactly, because "saturates somewhere around 40" is
    // not a measurement. Measured: timeInRange is 0.9952 at 36, 0.9990 at 37 and
    // exactly 1 at 38, which is where the fee stops moving.
    const feeAt = (width: number): number =>
      WITH_COSTS.points.find((point) => point.widthPct === width)!.feeUsd;

    expect(feeAt(37)).toBeLessThan(feeAt(38));
    expect(feeAt(38)).toBeCloseTo(1220.095717, 6);
    expect(feeAt(39)).toBe(feeAt(38));
    expect(feeAt(99)).toBe(feeAt(38));
  });

  it("keeps improving netUsd past the fee saturation, because only IL responds", () => {
    // The subtlety that makes the curve monotone even where the fee is flat: a
    // wider range reduces IL, so net keeps rising with a frozen numerator.
    const at39 = WITH_COSTS.points.find((point) => point.widthPct === 39)!;
    const at99 = WITH_COSTS.points.at(-1)!;

    expect(at99.feeUsd).toBeCloseTo(at39.feeUsd, 10);
    expect(at99.ilUsd).toBeGreaterThan(at39.ilUsd);
    expect(at99.netUsd).toBeGreaterThan(at39.netUsd);
  });
});

describe("plateau detection on the real curve", () => {
  it("reports a plateau rather than a single width at the configured tolerance", () => {
    // 82..99 are all within 1% of the best. Saying "width 99" alone would claim a
    // precision this model does not have.
    const optimum = findOptimum(WITH_COSTS.points, CONFIG.curve.plateauTolerance)!;

    expect(optimum.plateau).toEqual({ from: 82, to: 99 });
  });

  it("returns a single width at zero tolerance, where the peak is genuinely sharp", () => {
    // Sanity check on the other side: with an exact tolerance only the true
    // maximum qualifies, so no plateau is claimed.
    expect(findOptimum(WITH_COSTS.points, 0)!.plateau).toBeNull();
  });

  it("widens the plateau as the tolerance widens", () => {
    // A tighter tolerance must never produce a wider plateau. Monotonicity of the
    // plateau in the tolerance is the property that makes the number meaningful.
    const spans = [0.001, 0.01, 0.02, 0.05].map((tolerance) => {
      const optimum = findOptimum(WITH_COSTS.points, tolerance)!;
      return optimum.plateau!.from;
    });

    for (let index = 1; index < spans.length; index += 1) {
      expect(spans[index]!).toBeLessThanOrEqual(spans[index - 1]!);
    }
  });
});

describe("skipped widths", () => {
  it("does not silently drop a failing width", () => {
    // The count is part of the return type precisely so a hole cannot be
    // invisible. 1 skipped of 100 attempted.
    expect(WITH_COSTS.skipped).toBe(1);
    expect(WITH_COSTS.points.length + WITH_COSTS.skipped).toBe(100);
  });

  it("keeps the curve usable despite the hole", () => {
    // One point missing out of 100 is far below the 10% limit, so the curve is
    // returned rather than thrown.
    expect(WITH_COSTS.points.length).toBeGreaterThan(90);
  });
});

describe("purity", () => {
  it("returns the same curve on two identical calls", () => {
    const first = computeRangeCurve(curveInput());
    const second = computeRangeCurve(curveInput());

    expect(first.points).toEqual(second.points);
  });

  it("does not mutate the params it was given", () => {
    const params = { ...PARAMS, widthPct: 10 };
    computeRangeCurve({ ...curveInput(), params });

    expect(params.widthPct).toBe(10);
  });

  it("does not mutate the candle series", () => {
    const candles = SNAPSHOT.series.day;
    const before = candles.length;

    computeRangeCurve(curveInput());

    expect(candles).toHaveLength(before);
  });
});

describe("guards", () => {
  it("throws when the step is zero rather than looping forever", () => {
    const broken: AmbangConfig = { ...CONFIG, curve: { ...CONFIG.curve, stepPct: 0 } };

    expect(() => computeRangeCurve({ ...curveInput(), config: broken })).toThrow(/stepPct/);
  });

  it("throws when most widths fail, because that is an upstream fault", () => {
    // Narrowing the sweep to 95..100 makes the one refused width (100) a sixth of
    // the range instead of a hundredth, which crosses the 10% limit: 1 of 6 is
    // 16.7%. That is what the guard is for — a mostly-empty curve is not a curve,
    // and a single skipped point among a hundred is a different situation.
    const narrow: AmbangConfig = {
      ...CONFIG,
      curve: { ...CONFIG.curve, minWidthPct: 95, maxWidthPct: 100 },
    };

    expect(() => computeRangeCurve({ ...curveInput(), config: narrow })).toThrow(
      /1 of 6 widths could not be simulated/,
    );
  });

  it("never throws for a width of 100, it skips it", () => {
    // The one expected failure. Asserting it separately keeps the 99/1 split from
    // looking like an accident.
    expect(() => computeRangeCurve(curveInput())).not.toThrow();
    expect(WITH_COSTS.points.some((point) => point.widthPct === 100)).toBe(false);
  });

  it("rethrows an invalid parameter instead of counting it as an unsimulatable width", () => {
    // The skip path exists for widths the engine refuses, which are RangeErrors.
    // A bad `size` is a ClampError — a different class, and a caller mistake. If
    // the catch were widened to `Error`, this would silently become "99 widths
    // skipped" and the real problem would never surface.
    expect(() => computeRangeCurve(curveInput({ size: 0 }))).toThrow(/size must be within/);
  });

  it("rethrows rather than skipping when the parameter error is not a RangeError", () => {
    // Same case, asserted by class so the distinction is explicit in the test.
    expect(() => computeRangeCurve(curveInput({ size: 0 }))).not.toThrow(RangeError);
  });
});

describe("CurvePoint arithmetic", () => {
  it("holds netUsd = feeUsd - |ilUsd| - costUsd at every width", () => {
    // The identity ties the four reported columns together. If any of them were
    // read from a different place in the summary, this breaks.
    for (const point of WITH_COSTS.points) {
      expect(point.netUsd).toBeCloseTo(
        point.feeUsd - Math.abs(point.ilUsd) - point.costUsd,
        6,
      );
    }
  });

  it("reports every field as a finite number", () => {
    for (const point of WITH_COSTS.points as readonly CurvePoint[]) {
      for (const value of [point.netUsd, point.feeUsd, point.ilUsd, point.costUsd]) {
        expect(Number.isFinite(value)).toBe(true);
      }
    }
  });
});
