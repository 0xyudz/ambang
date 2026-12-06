import { describe, it, expect } from "vitest";

import { computeSwapCost } from "../../../../core/engine/costs/swap-cost.js";

/**
 * One function serves entry and exit. The tests cover both call shapes, because
 * the reason this is one function is that two copies would drift.
 */

const BASE = {
  sizeUsd: 1000,
  swapFee: 0.0025,
  slippagePct: 0.001,
  gasUsd: 0.02,
  swappedFraction: 0.5,
};

describe("the contract's worked example", () => {
  it("manual entry on $1,000 is exactly 2.27", () => {
    // 1000 * (0.0025 * 0.5 + 0.001) + 0.02
    //   = 1000 * (0.00125 + 0.001) + 0.02
    //   = 1000 * 0.00225 + 0.02
    //   = 2.25 + 0.02
    //   = 2.27
    expect(computeSwapCost(BASE)).toBeCloseTo(2.27, 10);
  });
});

describe("swappedFraction scales the swap fee, not the slippage", () => {
  it("a higher assumed conversion fraction costs more", () => {
    const manual = computeSwapCost(BASE);
    const zap = computeSwapCost({ ...BASE, swappedFraction: 1 });

    // 1000 * (0.0025 * 1 + 0.001) + 0.02 = 1000 * 0.0035 + 0.02 = 3.52
    //
    // The name of this case used to be "a single-asset zap costs more than a
    // manual entry", which claimed the two numbers describe two real deposit
    // styles. They do not: `swappedFraction` is an internal assumed conversion
    // fraction, and the `1` here is a bound of the model, not a zap the product
    // can perform. The arithmetic is unchanged and still pinned below.
    expect(zap).toBeCloseTo(3.52, 10);
    expect(zap).toBeGreaterThan(manual);
  });

  it("the difference is exactly the swap fee on the other half", () => {
    const manual = computeSwapCost(BASE);
    const zap = computeSwapCost({ ...BASE, swappedFraction: 1 });

    // Half the position pays an extra 0.25%: 1000 * 0.0025 * 0.5 = 1.25
    expect(zap - manual).toBeCloseTo(1.25, 10);
  });

  it("charges slippage on the full size even with no swap", () => {
    // swappedFraction 0 means nothing is swapped, so only slippage and gas remain.
    const cost = computeSwapCost({ ...BASE, swappedFraction: 0 });

    expect(cost).toBeCloseTo(1000 * 0.001 + 0.02, 10);
  });
});

describe("the formula is linear in size", () => {
  it("doubles when the position doubles", () => {
    const one = computeSwapCost(BASE);
    const two = computeSwapCost({ ...BASE, sizeUsd: 2000 });

    // Gas is constant, so the difference is not exactly 2x. The variable part is.
    expect(two - BASE.gasUsd).toBeCloseTo((one - BASE.gasUsd) * 2, 10);
  });

  it("leaves gas constant, because gas does not scale with size", () => {
    const small = computeSwapCost({ ...BASE, sizeUsd: 10 });
    const large = computeSwapCost({ ...BASE, sizeUsd: 1_000_000 });

    expect(large - small).toBeCloseTo(
      1_000_000 * (0.0025 * 0.5 + 0.001) - 10 * (0.0025 * 0.5 + 0.001),
      6,
    );
  });
});

describe("entry and exit are the same function", () => {
  it("gives an identical cost for the same inputs", () => {
    // There is no exit-specific path, so this holds by construction. The test
    // exists to state the contract: nothing may diverge between the two.
    expect(computeSwapCost(BASE)).toBe(computeSwapCost(BASE));
  });
});

describe("invalid input throws", () => {
  it("rejects a negative size, fee, slippage, or gas", () => {
    for (const key of ["sizeUsd", "swapFee", "slippagePct", "gasUsd"] as const) {
      expect(() => computeSwapCost({ ...BASE, [key]: -1 })).toThrow(new RegExp(key));
    }
  });

  it("rejects a swappedFraction above 1", () => {
    // More than the whole position cannot be swapped.
    expect(() => computeSwapCost({ ...BASE, swappedFraction: 1.5 })).toThrow(/swappedFraction/);
  });

  it("rejects non-finite values", () => {
    expect(() => computeSwapCost({ ...BASE, sizeUsd: Number.NaN })).toThrow(RangeError);
    expect(() => computeSwapCost({ ...BASE, slippagePct: Number.POSITIVE_INFINITY })).toThrow(
      RangeError,
    );
  });

  it("accepts zero gas, which a subsidised transaction could have", () => {
    expect(computeSwapCost({ ...BASE, gasUsd: 0 })).toBeCloseTo(2.25, 10);
  });
});
