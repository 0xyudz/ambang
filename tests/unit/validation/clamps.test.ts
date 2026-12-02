import { describe, it, expect } from "vitest";

import {
  ClampError,
  clampFeeTier,
  clampGasUsd,
  clampLookbackDays,
  clampSize,
  clampSlippage,
  clampWidthPct,
} from "../../../core/validation/clamps.js";

/**
 * Test 10 from `03-engine.md`.
 *
 * Table-driven so adding a parameter is one row. The table is the specification:
 * every parameter must reject both bounds, reject NaN, accept both bounds, and
 * name itself plus both bounds in the message.
 */

type Clamp = (value: number, min: number, max: number) => number;

const PARAMS: readonly { name: string; clamp: Clamp; min: number; max: number }[] = [
  { name: "widthPct", clamp: clampWidthPct, min: 1, max: 100 },
  { name: "size", clamp: clampSize, min: 10, max: 10_000_000 },
  { name: "lookbackDays", clamp: clampLookbackDays, min: 7, max: 730 },
  { name: "feeTier", clamp: clampFeeTier, min: 0, max: 0.1 },
  { name: "slippage", clamp: clampSlippage, min: 0, max: 0.5 },
  { name: "gasUsd", clamp: clampGasUsd, min: 0, max: 100 },
];

describe.each(PARAMS)("$name", ({ name, clamp, min, max }) => {
  it("accepts a value in the middle of the range", () => {
    const middle = (min + max) / 2;
    expect(clamp(middle, min, max)).toBe(middle);
  });

  it("accepts the value exactly at min", () => {
    expect(clamp(min, min, max)).toBe(min);
  });

  it("accepts the value exactly at max", () => {
    expect(clamp(max, min, max)).toBe(max);
  });

  it("throws ClampError below min", () => {
    const below = min - Math.abs(min === 0 ? 0.001 : min * 0.5);
    expect(() => clamp(below, min, max)).toThrow(ClampError);
  });

  it("throws ClampError above max", () => {
    expect(() => clamp(max + Math.abs(max) * 0.5 + 0.001, min, max)).toThrow(ClampError);
  });

  it("throws on NaN, which a naive range check would let through", () => {
    expect(() => clamp(Number.NaN, min, max)).toThrow(ClampError);
  });

  it("throws on Infinity and -Infinity", () => {
    expect(() => clamp(Number.POSITIVE_INFINITY, min, max)).toThrow(ClampError);
    expect(() => clamp(Number.NEGATIVE_INFINITY, min, max)).toThrow(ClampError);
  });

  it("names the parameter and both bounds in the message", () => {
    const below = min - Math.abs(min === 0 ? 0.001 : min * 0.5);
    expect(() => clamp(below, min, max)).toThrow(
      `${name} must be within [${min}, ${max}], got `,
    );
  });

  it("carries the structured fields so a caller can render its own message", () => {
    const below = min - Math.abs(min === 0 ? 0.001 : min * 0.5);
    try {
      clamp(below, min, max);
      expect.unreachable("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(ClampError);
      const clampError = error as ClampError;
      expect(clampError.param).toBe(name);
      expect(clampError.value).toBe(below);
      expect(clampError.min).toBe(min);
      expect(clampError.max).toBe(max);
    }
  });
});

describe("NaN reporting", () => {
  it("says got NaN rather than an empty value", () => {
    expect(() => clampWidthPct(Number.NaN, 1, 100)).toThrow(
      "widthPct must be within [1, 100], got NaN",
    );
  });

  it("reports -0 distinctly instead of collapsing it to 0", () => {
    // -0 is inside [1, 100]? No: -0 < 1, so it must be rejected and reported
    // as -0. String(-0) is "0", which would misreport what the caller passed.
    expect(() => clampWidthPct(-0, 1, 100)).toThrow("got -0");
  });
});

describe("the six clamps are independent", () => {
  it("export six distinct functions", () => {
    const fns = PARAMS.map((entry) => entry.clamp);
    expect(new Set(fns).size).toBe(6);
  });

  it("a value valid for one parameter is still checked against that parameter's own name", () => {
    // 100 is a legal widthPct but an illegal feeTier. The same number must not
    // silently pass because some other parameter allows it.
    expect(clampWidthPct(100, 1, 100)).toBe(100);
    expect(() => clampFeeTier(100, 0, 0.1)).toThrow(/feeTier must be within/);
  });
});
