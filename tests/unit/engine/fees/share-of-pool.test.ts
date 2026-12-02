import { describe, it, expect } from "vitest";

import { shareOfPool } from "../../../../core/engine/fees/share-of-pool.js";

/**
 * The share is the position divided by the pool **including** the position.
 *
 * The off-by-one-denominator version, `size / tvl`, is the bug this file exists
 * to catch: it reports `1.0` at `size === tvl`, claiming a position earns every
 * dollar of fees in a pool it owns half of.
 */

describe("the contract's worked example", () => {
  it("1000 / (10000 + 1000) is 0.0909...", () => {
    expect(shareOfPool(1000, 10_000)).toBeCloseTo(0.0909090909, 10);
  });
});

describe("an empty pool", () => {
  it("returns exactly 1, because the position is the whole pool", () => {
    expect(shareOfPool(1000, 0)).toBe(1);
  });

  it("returns 1 for any positive size", () => {
    for (const size of [1, 100, 1_000_000]) {
      expect(shareOfPool(size, 0)).toBe(1);
    }
  });
});

describe("the denominator includes the position", () => {
  it("reports 0.5 when the position equals the existing TVL", () => {
    // `size / tvl` would say 1 here. The position is half the resulting pool.
    expect(shareOfPool(1000, 1000)).toBe(0.5);
  });

  it("reports 0.25 when the position is a third of the existing TVL", () => {
    expect(shareOfPool(1000, 3000)).toBe(0.25);
  });

  it("never reaches 1 while the pool is non-empty", () => {
    for (const tvl of [1, 100, 1e6, 1e12]) {
      expect(shareOfPool(1000, tvl)).toBeLessThan(1);
    }
  });
});

describe("monotonicity", () => {
  it("decreases strictly as TVL grows", () => {
    const shares = [0, 1, 100, 1000, 10_000, 100_000, 1e6, 1e9].map((tvl) =>
      shareOfPool(1000, tvl),
    );

    for (let index = 1; index < shares.length; index += 1) {
      expect(shares[index]!).toBeLessThan(shares[index - 1]!);
    }
  });

  it("increases as the position grows", () => {
    const shares = [100, 1000, 10_000, 100_000].map((size) => shareOfPool(size, 10_000));

    for (let index = 1; index < shares.length; index += 1) {
      expect(shares[index]!).toBeGreaterThan(shares[index - 1]!);
    }
  });

  it("is always a fraction", () => {
    for (const [size, tvl] of [[1, 0], [1000, 10_000], [1e6, 1]] as const) {
      const share = shareOfPool(size, tvl);
      expect(share).toBeGreaterThan(0);
      expect(share).toBeLessThanOrEqual(1);
    }
  });
});

describe("the known understatement on concentrated pools", () => {
  it("is below the share of active liquidity whenever some TVL is idle", () => {
    // A CLMM pool reports all TVL, but only the active tick range earns. With
    // 10% of TVL active, the true earning share is S/(0.1T + S), which is larger.
    const size = 1000;
    const tvl = 1_000_000;
    const active = tvl * 0.1;

    const reported = shareOfPool(size, tvl);
    const trueActive = size / (active + size);

    expect(reported).toBeLessThan(trueActive);
  });

  it("is exact when all TVL is active, as on a constant-product pool", () => {
    const size = 1000;
    const tvl = 1_000_000;

    expect(shareOfPool(size, tvl)).toBe(size / (tvl + size));
  });
});

describe("invalid input throws", () => {
  it("rejects a negative TVL", () => {
    expect(() => shareOfPool(1000, -1)).toThrow(/tvlUsd/);
  });

  it("rejects a zero or negative size", () => {
    expect(() => shareOfPool(0, 10_000)).toThrow(/sizeUsd/);
    expect(() => shareOfPool(-1000, 10_000)).toThrow(/sizeUsd/);
  });

  it("rejects non-finite values", () => {
    expect(() => shareOfPool(Number.NaN, 10_000)).toThrow(RangeError);
    expect(() => shareOfPool(1000, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});
