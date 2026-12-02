import { describe, it, expect } from "vitest";

import { estimateSlippage } from "../../../../core/engine/costs/slippage-estimate.js";

/**
 * The estimate is deliberately simple, so the tests are about the two things that
 * can go wrong: the arithmetic, and the cap hiding itself.
 *
 * Config values used here match `config/config.json`: coefficient 0.5, cap 0.05.
 */

const CONFIG = { coefficient: 0.5, cap: 0.05 };

describe("the contract's worked example", () => {
  it("1000 / 1_000_000 * 0.5 is 0.0005", () => {
    const pct = estimateSlippage({ sizeUsd: 1000, reserveInUsd: 1_000_000, ...CONFIG });

    expect(pct).toBeCloseTo(0.0005, 12);
  });
});

describe("it scales linearly with size", () => {
  it("doubles when the position doubles", () => {
    const one = estimateSlippage({ sizeUsd: 1000, reserveInUsd: 1_000_000, ...CONFIG });
    const two = estimateSlippage({ sizeUsd: 2000, reserveInUsd: 1_000_000, ...CONFIG });

    expect(two).toBeCloseTo(one * 2, 12);
  });

  it("halves when the pool doubles", () => {
    const shallow = estimateSlippage({ sizeUsd: 1000, reserveInUsd: 1_000_000, ...CONFIG });
    const deep = estimateSlippage({ sizeUsd: 1000, reserveInUsd: 2_000_000, ...CONFIG });

    expect(deep).toBeCloseTo(shallow / 2, 12);
  });

  it("is proportional to the coefficient", () => {
    const half = estimateSlippage({
      sizeUsd: 1000,
      reserveInUsd: 1_000_000,
      coefficient: 0.25,
      cap: 0.05,
    });
    const full = estimateSlippage({ sizeUsd: 1000, reserveInUsd: 1_000_000, ...CONFIG });

    expect(full).toBeCloseTo(half * 2, 12);
  });
});

describe("the cap", () => {
  it("returns the cap when the raw estimate exceeds it", () => {
    // raw = 0.5 * 500_000 / 1_000_000 = 0.25, far above the 0.05 cap.
    const pct = estimateSlippage({ sizeUsd: 500_000, reserveInUsd: 1_000_000, ...CONFIG });

    expect(pct).toBe(CONFIG.cap);
  });

  it("is detectable by the caller, because the value equals the cap exactly", () => {
    // This is the documented way for the UI to know it must say "clamped".
    const pct = estimateSlippage({ sizeUsd: 10_000_000, reserveInUsd: 1_000_000, ...CONFIG });

    expect(pct).toBe(CONFIG.cap);
    expect(pct === CONFIG.cap).toBe(true);
  });

  it("does not clamp when the raw estimate is below it", () => {
    const pct = estimateSlippage({ sizeUsd: 1000, reserveInUsd: 1_000_000, ...CONFIG });

    expect(pct).toBeLessThan(CONFIG.cap);
  });

  it("returns exactly the raw value when raw equals the cap", () => {
    // raw = 0.5 * 100_000 / 1_000_000 = 0.05, exactly the cap.
    const pct = estimateSlippage({ sizeUsd: 100_000, reserveInUsd: 1_000_000, ...CONFIG });

    expect(pct).toBe(CONFIG.cap);
  });

  it("never exceeds the cap for any size", () => {
    for (const size of [1, 1000, 100_000, 1e9]) {
      expect(estimateSlippage({ sizeUsd: size, reserveInUsd: 1_000_000, ...CONFIG })).toBeLessThanOrEqual(
        CONFIG.cap,
      );
    }
  });
});

describe("monotonicity", () => {
  it("increases as the position grows", () => {
    const values = [100, 1000, 10_000, 100_000].map((size) =>
      estimateSlippage({ sizeUsd: size, reserveInUsd: 10_000_000, ...CONFIG }),
    );

    for (let index = 1; index < values.length; index += 1) {
      expect(values[index]!).toBeGreaterThan(values[index - 1]!);
    }
  });

  it("decreases as the pool deepens", () => {
    const values = [100_000, 1_000_000, 10_000_000].map((reserve) =>
      estimateSlippage({ sizeUsd: 1000, reserveInUsd: reserve, ...CONFIG }),
    );

    for (let index = 1; index < values.length; index += 1) {
      expect(values[index]!).toBeLessThan(values[index - 1]!);
    }
  });
});

describe("invalid input throws", () => {
  it("rejects a zero reserve, which would divide by zero", () => {
    expect(() => estimateSlippage({ sizeUsd: 1000, reserveInUsd: 0, ...CONFIG })).toThrow(
      /reserveInUsd/,
    );
  });

  it("rejects a negative reserve", () => {
    expect(() => estimateSlippage({ sizeUsd: 1000, reserveInUsd: -1, ...CONFIG })).toThrow(
      /reserveInUsd/,
    );
  });

  it("rejects a zero or negative size", () => {
    expect(() => estimateSlippage({ sizeUsd: 0, reserveInUsd: 1_000_000, ...CONFIG })).toThrow(
      /sizeUsd/,
    );
    expect(() => estimateSlippage({ sizeUsd: -1, reserveInUsd: 1_000_000, ...CONFIG })).toThrow(
      /sizeUsd/,
    );
  });

  it("rejects a negative coefficient or cap", () => {
    expect(() =>
      estimateSlippage({ sizeUsd: 1000, reserveInUsd: 1_000_000, coefficient: -0.5, cap: 0.05 }),
    ).toThrow(/coefficient/);
    expect(() =>
      estimateSlippage({ sizeUsd: 1000, reserveInUsd: 1_000_000, coefficient: 0.5, cap: -1 }),
    ).toThrow(/cap/);
  });

  it("rejects non-finite values", () => {
    expect(() =>
      estimateSlippage({ sizeUsd: Number.NaN, reserveInUsd: 1_000_000, ...CONFIG }),
    ).toThrow(RangeError);
    expect(() =>
      estimateSlippage({ sizeUsd: 1000, reserveInUsd: Number.POSITIVE_INFINITY, ...CONFIG }),
    ).toThrow(RangeError);
  });

  it("accepts a zero coefficient, which means no slippage modelled", () => {
    expect(
      estimateSlippage({ sizeUsd: 1000, reserveInUsd: 1_000_000, coefficient: 0, cap: 0.05 }),
    ).toBe(0);
  });
});
