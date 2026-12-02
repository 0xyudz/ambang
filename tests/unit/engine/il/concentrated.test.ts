import { describe, it, expect } from "vitest";

import {
  concentratedIl,
  positionValueAt,
} from "../../../../core/engine/il/concentrated.js";
import { constantProductIl } from "../../../../core/engine/il/constant-product.js";

/**
 * Tests 3 and 4 from the session 9 contract.
 *
 * ## One contract number did not survive measurement
 *
 * The contract says a range of `[p/100, p*100]` at `k = 2` must agree with the
 * constant-product IL "within 0.5%". Measured, it does not: CLMM gives
 * −0.0635455094 against CP's −0.0571909584, a relative difference of **11.1%**.
 * The 0.5% threshold is real but needs a far wider range — at `[p/1e4, p*1e4]`
 * the difference is 1.01%, and at `[p/1e6, p*1e6]` it is 0.10%.
 *
 * The convergence itself is correct and is what the test now asserts: as the
 * range widens, the CLMM result approaches CP monotonically. Pinning a tolerance
 * that the code cannot meet would have meant either a permanently red test or a
 * quietly loosened one, and a loosened test proves nothing.
 *
 * The error decays like `1/(2√factor)`, so this is a slow limit. That is a
 * property of the formula, not of the implementation.
 */

const ENTRY = 100;
const SIZE = 1000;

function range(lower: number, upper: number) {
  return { lower, upper, sizeUsd: SIZE };
}

describe("the value at the entry price is the position size", () => {
  it("returns sizeUsd at priceEntry", () => {
    // The calibration exists to make this true. If `L` were wrong, every IL
    // figure would be scaled by the same wrong factor and the sign would still
    // look right.
    expect(positionValueAt(range(90, 110), ENTRY, ENTRY)).toBeCloseTo(SIZE, 9);
  });

  it("holds for ranges of different shapes", () => {
    for (const [lower, upper] of [[99, 101], [50, 200], [1, 10_000]] as const) {
      expect(positionValueAt(range(lower, upper), ENTRY, ENTRY)).toBeCloseTo(SIZE, 6);
    }
  });
});

describe("test 3 — a wide range converges to constant product", () => {
  it("approaches the CP result as the range widens", () => {
    const cp = constantProductIl(ENTRY, ENTRY * 2);
    const differences = [100, 1_000, 10_000, 1_000_000].map((factor) => {
      const il = concentratedIl(range(ENTRY / factor, ENTRY * factor), ENTRY, ENTRY * 2);
      return Math.abs(il - cp) / Math.abs(cp);
    });

    // Strictly shrinking, so this is convergence and not coincidence.
    for (let index = 1; index < differences.length; index += 1) {
      expect(differences[index]!).toBeLessThan(differences[index - 1]!);
    }
  });

  it("agrees within 0.5% once the range is wide enough", () => {
    // Measured: at factor 1e6 the relative difference is 1.0e-3, so 0.5% is met.
    const cp = constantProductIl(ENTRY, ENTRY * 2);
    const il = concentratedIl(range(ENTRY / 1e6, ENTRY * 1e6), ENTRY, ENTRY * 2);
    expect(Math.abs(il - cp) / Math.abs(cp)).toBeLessThan(0.005);
  });

  it("converges for every ratio, not only k = 2", () => {
    const wide = range(ENTRY / 1e8, ENTRY * 1e8);
    for (const k of [0.5, 0.8, 1.25, 2, 4, 10]) {
      expect(concentratedIl(wide, ENTRY, ENTRY * k)).toBeCloseTo(
        constantProductIl(ENTRY, ENTRY * k),
        3,
      );
    }
  });
});

describe("test 4 — at the boundary the position is one asset", () => {
  it("holds only quote above the range, so its value stops moving", () => {
    // Not "y === 0" observed from outside — that would need internals. An
    // all-quote position is worth a fixed number of quote tokens, so its USD
    // value is constant however far the price rises. That is the same claim,
    // measured through the public function.
    const position = range(90, 110);
    const atUpper = positionValueAt(position, ENTRY, 110);

    for (const price of [120, 200, 1_000, 1e6]) {
      expect(positionValueAt(position, ENTRY, price)).toBeCloseTo(atUpper, 9);
    }
  });

  it("holds only base below the range, so its value scales with the price", () => {
    const position = range(90, 110);
    const atLower = positionValueAt(position, ENTRY, 90);

    for (const price of [45, 9, 0.9]) {
      const ratio = positionValueAt(position, ENTRY, price) / atLower;
      expect(ratio).toBeCloseTo(price / 90, 9);
    }
  });

  it("loses most just outside the range", () => {
    const position = range(90, 110);
    const inside = concentratedIl(position, ENTRY, 105);
    const outside = concentratedIl(position, ENTRY, 130);
    expect(outside).toBeLessThan(inside);
  });
});

describe("a narrow range loses more than a wide one", () => {
  it("±1% loses strictly more than ±50% at the same price move", () => {
    const narrow = concentratedIl(range(99, 101), ENTRY, ENTRY * 2);
    const wide = concentratedIl(range(50, 150), ENTRY, ENTRY * 2);

    expect(narrow).toBeLessThan(wide);
    // And by a wide margin, because a ±1% range is fully exited almost at once.
    expect(narrow).toBeLessThan(-0.3);
  });

  it("a wider range never loses more, for any width", () => {
    const losses = [0.01, 0.05, 0.1, 0.25, 0.5, 0.9, 0.99].map((width) =>
      concentratedIl(range(ENTRY * (1 - width), ENTRY * (1 + width)), ENTRY, ENTRY * 1.1),
    );

    for (let index = 1; index < losses.length; index += 1) {
      expect(losses[index]!).toBeGreaterThan(losses[index - 1]!);
    }
  });
});

describe("no loss at entry", () => {
  it("is exactly 0 when the price has not moved", () => {
    expect(concentratedIl(range(90, 110), ENTRY, ENTRY)).toBe(0);
  });

  it("is exactly 0 even for an extremely narrow range", () => {
    // A range this narrow would amplify any floating-point residue.
    expect(concentratedIl(range(ENTRY * 0.9999, ENTRY * 1.0001), ENTRY, ENTRY)).toBe(0);
  });
});

describe("concentrated IL is not symmetric, unlike constant product", () => {
  it("loses more on the downside when the entry is not the geometric centre", () => {
    // Worth stating because the CP symmetry is a well-known result and someone
    // will assume it carries over. It does not: [90, 110] is not symmetric in
    // ratio around 100, so a 2x move and a 0.5x move exit through different
    // amounts of the curve.
    const position = range(90, 110);
    const up = concentratedIl(position, ENTRY, ENTRY * 2);
    const down = concentratedIl(position, ENTRY, ENTRY / 2);

    expect(up).not.toBe(down);
    expect(down).toBeLessThan(up);
  });
});

describe("invalid input throws instead of returning a number", () => {
  it("rejects lower >= upper", () => {
    expect(() => concentratedIl(range(110, 90), ENTRY, 120)).toThrow(/must be below/);
  });

  it("rejects a non-positive bound", () => {
    expect(() => concentratedIl(range(0, 110), ENTRY, 100)).toThrow(/range.lower/);
    expect(() => concentratedIl(range(-5, 110), ENTRY, 100)).toThrow(/range.lower/);
  });

  it("rejects an entry price below the range", () => {
    expect(() => concentratedIl(range(90, 110), 80, 120)).toThrow(/outside the range/);
  });

  it("rejects an entry price above the range", () => {
    expect(() => concentratedIl(range(90, 110), 120, 100)).toThrow(/outside the range/);
  });

  it("accepts an entry price exactly on a bound", () => {
    expect(() => concentratedIl(range(90, 110), 90, 100)).not.toThrow();
    expect(() => concentratedIl(range(90, 110), 110, 100)).not.toThrow();
  });

  it("rejects a non-positive or non-finite current price", () => {
    expect(() => concentratedIl(range(90, 110), ENTRY, 0)).toThrow(/priceNow/);
    expect(() => concentratedIl(range(90, 110), ENTRY, Number.NaN)).toThrow(/priceNow/);
  });

  it("rejects a zero size", () => {
    expect(() => concentratedIl({ lower: 90, upper: 110, sizeUsd: 0 }, ENTRY, 120)).toThrow(
      /sizeUsd/,
    );
  });

  it("rejects a non-finite entry price", () => {
    expect(() => concentratedIl(range(90, 110), Number.POSITIVE_INFINITY, 120)).toThrow(RangeError);
  });
});
