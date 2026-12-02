import { describe, it, expect } from "vitest";

import { formatPct, formatPctPoints } from "../../../core/format/pct.js";

/**
 * The two functions exist because one function cannot serve both conventions
 * without lying about one of them. These tests pin the distinction, because the
 * failure mode is a plausible-looking number that is wrong by a factor of 100.
 */

describe("formatPct takes a fraction", () => {
  it("renders -0.0572 as -5,72%", () => {
    expect(formatPct(-0.0572)).toBe("-5,72%");
  });

  it("renders 0.0025 as 0,25%", () => {
    expect(formatPct(0.0025)).toBe("0,25%");
  });

  it("renders 1 as 100,00%", () => {
    expect(formatPct(1)).toBe("100,00%");
  });

  it("renders 0 as 0,00%", () => {
    expect(formatPct(0)).toBe("0,00%");
  });

  it("multiplies once, without floating-point drift", () => {
    // 0.0572 * 100 is 5.719999999999999; Intl's percent style handles this.
    expect(formatPct(0.0572)).toBe("5,72%");
  });

  it("uses the pinned locale separators", () => {
    expect(formatPct(0.1234)).toBe("12,34%");
    expect(formatPct(0.1234)).not.toBe("12.34%");
  });

  it("honours a custom digit count", () => {
    expect(formatPct(0.0572, 0)).toBe("6%");
    expect(formatPct(0.0572, 4)).toBe("5,7200%");
  });

  it("normalizes negative zero", () => {
    expect(formatPct(-0)).toBe("0,00%");
  });

  it("throws on non-finite input", () => {
    expect(() => formatPct(Number.NaN)).toThrow(RangeError);
    expect(() => formatPct(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("formatPctPoints takes percentage points", () => {
  it("renders 10 as 10,00%", () => {
    expect(formatPctPoints(10)).toBe("10,00%");
  });

  it("does not multiply, so 0.1 is a tenth of a percent", () => {
    expect(formatPctPoints(0.1)).toBe("0,10%");
  });

  it("renders 100 as 100,00%", () => {
    expect(formatPctPoints(100)).toBe("100,00%");
  });

  it("renders a negative percentage point value with the sign first", () => {
    expect(formatPctPoints(-5.72)).toBe("-5,72%");
  });

  it("honours a custom digit count", () => {
    expect(formatPctPoints(10, 0)).toBe("10%");
    expect(formatPctPoints(10, 3)).toBe("10,000%");
  });

  it("uses the pinned locale separators", () => {
    expect(formatPctPoints(1234.5)).toBe("1.234,50%");
  });

  it("normalizes negative zero", () => {
    expect(formatPctPoints(-0)).toBe("0,00%");
  });

  it("throws on non-finite input", () => {
    expect(() => formatPctPoints(Number.NaN)).toThrow(RangeError);
  });
});

describe("the two conventions are visibly different", () => {
  it("gives different output for the same number", () => {
    // 0.0572 as a fraction is 5,72%; as points it is 0,06%. The names are what
    // stop a caller from picking the wrong one.
    expect(formatPct(0.0572)).toBe("5,72%");
    expect(formatPctPoints(0.0572)).toBe("0,06%");
    expect(formatPct(0.0572)).not.toBe(formatPctPoints(0.0572));
  });

  it("agrees only when the fraction happens to be a hundredth of the points", () => {
    expect(formatPct(0.1)).toBe("10,00%");
    expect(formatPctPoints(10)).toBe("10,00%");
  });
});
