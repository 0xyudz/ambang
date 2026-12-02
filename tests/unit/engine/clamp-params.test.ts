import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { clampParams } from "../../../core/engine/clamp-params.js";
import { ClampError } from "../../../core/validation/clamps.js";
import type { AmbangConfig } from "../../../core/types/config.js";
import type { SimParams } from "../../../core/types/sim-params.js";

/**
 * `clampParams` fixes the order and supplies the bounds; the comparison itself
 * lives in `validation/clamps.ts` and is tested there. What this file pins is the
 * contract between the two: every parameter goes through its own clamp, and the
 * bounds come from config rather than from code.
 */

const CONFIG = JSON.parse(
  readFileSync(new URL("../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const VALID: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 90,
  model: "clmm",
  includeCosts: true,
  gasUsd: 0.02,
  swappedFraction: 0.5,
  feeTier: 0.003,
};

describe("valid parameters pass through unchanged", () => {
  it("returns every field with its original value", () => {
    expect(clampParams(VALID, CONFIG)).toEqual(VALID);
  });

  it("keeps the model and includeCosts untouched, because they are choices", () => {
    const result = clampParams({ ...VALID, model: "cp", includeCosts: false }, CONFIG);

    expect(result.model).toBe("cp");
    expect(result.includeCosts).toBe(false);
  });

  it("accepts the exact minimum of each range", () => {
    const { clamps } = CONFIG;

    expect(() =>
      clampParams(
        {
          ...VALID,
          size: clamps.size.min,
          widthPct: clamps.widthPct.min,
          lookbackDays: clamps.lookbackDays.min,
          gasUsd: clamps.gasUsd.min,
          swappedFraction: clamps.slippage.min,
          feeTier: clamps.feeTier.min,
        },
        CONFIG,
      ),
    ).not.toThrow();
  });

  it("accepts the exact maximum of each range", () => {
    const { clamps } = CONFIG;

    expect(() =>
      clampParams(
        {
          ...VALID,
          size: clamps.size.max,
          widthPct: clamps.widthPct.max,
          lookbackDays: clamps.lookbackDays.max,
          gasUsd: clamps.gasUsd.max,
          swappedFraction: clamps.slippage.max,
          feeTier: clamps.feeTier.max,
        },
        CONFIG,
      ),
    ).not.toThrow();
  });
});

describe("every parameter is guarded by its own clamp", () => {
  const cases: readonly (readonly [keyof SimParams, number, RegExp])[] = [
    ["size", 1, /size/],
    ["widthPct", 0, /widthPct/],
    ["lookbackDays", 6, /lookbackDays/],
    ["gasUsd", -1, /gasUsd/],
    ["swappedFraction", 2, /slippage/],
    ["feeTier", 0.5, /feeTier/],
  ];

  for (const [field, value, pattern] of cases) {
    it(`rejects ${field} = ${value}`, () => {
      expect(() => clampParams({ ...VALID, [field]: value }, CONFIG)).toThrow(pattern);
    });
  }

  it("throws ClampError, so the caller can read param, value, min and max", () => {
    expect(() => clampParams({ ...VALID, widthPct: 0 }, CONFIG)).toThrow(ClampError);

    try {
      clampParams({ ...VALID, widthPct: 0 }, CONFIG);
    } catch (error) {
      const clampError = error as ClampError;
      expect(clampError.param).toBe("widthPct");
      expect(clampError.value).toBe(0);
      expect(clampError.min).toBe(CONFIG.clamps.widthPct.min);
      expect(clampError.max).toBe(CONFIG.clamps.widthPct.max);
    }
  });

  it("rejects NaN in any numeric field", () => {
    for (const field of ["size", "widthPct", "lookbackDays", "gasUsd", "feeTier"] as const) {
      expect(() => clampParams({ ...VALID, [field]: Number.NaN }, CONFIG)).toThrow(ClampError);
    }
  });
});

describe("the window is bounded by config only, not by the data", () => {
  it("accepts a window longer than any snapshot, because that is sliceWindow's job", () => {
    // Regression for a real bug: an earlier version narrowed the maximum to
    // `min(configMax, availableDays)`, which made the "Requested N days but
    // snapshot has M" guard unreachable. The clamp answers "is this inside the
    // configured bounds"; whether the snapshot can fill it is a separate
    // question with a separate message.
    expect(() => clampParams({ ...VALID, lookbackDays: 730 }, CONFIG)).not.toThrow();
  });

  it("still rejects a window beyond the configured maximum", () => {
    expect(() => clampParams({ ...VALID, lookbackDays: 731 }, CONFIG)).toThrow(/lookbackDays/);
  });
});

describe("bounds come from config, not from code", () => {
  it("respects a tightened config", () => {
    const tightened: AmbangConfig = {
      ...CONFIG,
      clamps: { ...CONFIG.clamps, widthPct: { min: 5, max: 20 } },
    };

    expect(() => clampParams({ ...VALID, widthPct: 4 }, tightened)).toThrow(/widthPct/);
    expect(() => clampParams({ ...VALID, widthPct: 21 }, tightened)).toThrow(/widthPct/);
    expect(clampParams({ ...VALID, widthPct: 15 }, tightened).widthPct).toBe(15);
  });
});
