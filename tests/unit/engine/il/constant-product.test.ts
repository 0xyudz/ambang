import { describe, it, expect } from "vitest";

import { constantProductIl } from "../../../../core/engine/il/constant-product.js";

/**
 * Tests 1 and 2 from the session 9 contract.
 *
 * The two pinned values (−0.0572 at k=2, −0.2000 at k=4) come from the formula
 * itself. The more valuable tests here are the *properties*: symmetry in
 * `k` and `1/k`, exact zero at entry, and monotonicity in the size of the move.
 * A wrong implementation can hit two numbers by luck; it cannot be symmetric and
 * monotone by luck.
 */

const ENTRY = 100;

describe("the two pinned values", () => {
  it("k = 2 loses about 5.72%", () => {
    expect(constantProductIl(ENTRY, ENTRY * 2)).toBeCloseTo(-0.0572, 4);
  });

  it("k = 4 loses exactly 20%", () => {
    expect(constantProductIl(ENTRY, ENTRY * 4)).toBeCloseTo(-0.2, 4);
  });
});

describe("no loss at entry", () => {
  it("returns exactly 0 when the price has not moved", () => {
    // Exactly, not approximately: this value is displayed as a percentage and a
    // residue would render as "-0,00%".
    expect(constantProductIl(ENTRY, ENTRY)).toBe(0);
    expect(Object.is(constantProductIl(ENTRY, ENTRY), -0)).toBe(false);
  });
});

describe("symmetry — the property that explains why LPs get run over", () => {
  it("a 2x move loses exactly what a 0.5x move loses", () => {
    expect(constantProductIl(ENTRY, ENTRY * 2)).toBe(constantProductIl(ENTRY, ENTRY / 2));
  });

  it("holds for several ratios, not just the pinned one", () => {
    for (const k of [1.25, 1.5, 2, 3, 4, 10]) {
      expect(constantProductIl(ENTRY, ENTRY * k)).toBeCloseTo(
        constantProductIl(ENTRY, ENTRY / k),
        12,
      );
    }
  });

  it("means a one-directional move and its inverse are equally costly", () => {
    // The product narrative depends on this: an LP is not protected by a price
    // that returns to where it started, because the loss is taken on the way out.
    const up = constantProductIl(ENTRY, ENTRY * 4);
    const down = constantProductIl(ENTRY, ENTRY / 4);
    expect(up).toBe(down);
  });
});

describe("monotonicity", () => {
  it("loses more as the move grows", () => {
    const losses = [1.1, 1.25, 1.5, 2, 3, 4, 10].map((k) =>
      constantProductIl(ENTRY, ENTRY * k),
    );

    for (let index = 1; index < losses.length; index += 1) {
      expect(losses[index]!).toBeLessThan(losses[index - 1]!);
    }
  });

  it("never returns a positive number", () => {
    for (const k of [0.01, 0.5, 0.99, 1, 1.01, 2, 100]) {
      expect(constantProductIl(ENTRY, ENTRY * k)).toBeLessThanOrEqual(0);
    }
  });

  it("approaches -100% as the price goes to zero", () => {
    expect(constantProductIl(ENTRY, ENTRY * 1e-9)).toBeLessThan(-0.9999);
  });
});

describe("price scale does not matter", () => {
  it("only the ratio is used", () => {
    expect(constantProductIl(1, 2)).toBeCloseTo(constantProductIl(50_000, 100_000), 12);
  });
});

describe("invalid input throws instead of returning a number", () => {
  it("rejects a zero entry price", () => {
    expect(() => constantProductIl(0, 100)).toThrow(RangeError);
  });

  it("rejects a negative entry price", () => {
    expect(() => constantProductIl(-100, 100)).toThrow(/priceEntry/);
  });

  it("rejects a zero current price", () => {
    expect(() => constantProductIl(100, 0)).toThrow(/priceNow/);
  });

  it("rejects NaN", () => {
    expect(() => constantProductIl(Number.NaN, 100)).toThrow(RangeError);
  });

  it("rejects Infinity", () => {
    expect(() => constantProductIl(100, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("names the offending parameter", () => {
    expect(() => constantProductIl(100, -1)).toThrow(/priceNow must be a positive finite number/);
  });
});
