import { describe, it, expect } from "vitest";

import { formatCanonicalNumber } from "../../../core/hash/canonical-number.js";

/**
 * The number formatter is where hash determinism is actually won or lost.
 *
 * The cases below are not arbitrary. Each one is a value where JavaScript's
 * default `String()` produces something a reader would not expect — exponent
 * notation, a negative zero, a non-finite sentinel — or where the obvious
 * implementation (`toFixed`, `toString(10)`, `Intl.NumberFormat`) would produce
 * a different answer on a different machine.
 */

describe("exponent notation is expanded, never emitted", () => {
  it("writes 1e-7 as 0.0000001", () => {
    // String(1e-7) is "1e-7". This is the case the whole formatter exists for.
    expect(String(1e-7)).toBe("1e-7");
    expect(formatCanonicalNumber(1e-7)).toBe("0.0000001");
  });

  it("writes a negative small number with the sign outside", () => {
    expect(formatCanonicalNumber(-1e-7)).toBe("-0.0000001");
  });

  it("writes 1.5e-8 with the mantissa digits preserved in order", () => {
    // Naive "shift the decimal point" code often produces 0.00000015 here by
    // dropping the 5, or 0.000000015 with the digits reversed.
    expect(formatCanonicalNumber(1.5e-8)).toBe("0.000000015");
  });

  it("writes the smallest subnormal as plain decimal, not as an exponent", () => {
    const text = formatCanonicalNumber(Number.MIN_VALUE);
    expect(text).not.toMatch(/e/i);
    expect(text.startsWith("0.0")).toBe(true);
    expect(text.endsWith("5")).toBe(true);
  });

  it("writes 1e21 as a long integer, not 1e+21", () => {
    expect(String(1e21)).toBe("1e+21");
    expect(formatCanonicalNumber(1e21)).toBe("1000000000000000000000");
  });

  it("writes a mantissa with several digits at a large exponent correctly", () => {
    expect(formatCanonicalNumber(1.234e21)).toBe("1234000000000000000000");
  });

  it("writes a large negative number without exponent notation", () => {
    expect(formatCanonicalNumber(-1.5e21)).toBe("-1500000000000000000000");
  });

  it("leaves a plain integer that is not in exponent form untouched", () => {
    expect(formatCanonicalNumber(1234567890123)).toBe("1234567890123");
    expect(formatCanonicalNumber(1234567890123)).not.toMatch(/e/i);
  });
});

describe("trailing zeros never appear", () => {
  it("writes 1.5 as 1.5", () => {
    // The `1.50` case from the brief cannot arrive as a distinct value: the
    // literal collapses to the same double before the function sees it. What is
    // testable is that the shortest round-tripping text is what comes out.
    expect(formatCanonicalNumber(1.5)).toBe("1.5");
    expect(formatCanonicalNumber(1.5)).toBe(String(1.5));
  });

  it("never pads a whole number with a decimal point", () => {
    // `toFixed(2)`-style formatting would produce "100.00"; the canonical form
    // must not.
    expect(formatCanonicalNumber(100)).not.toContain(".");
  });

  it("writes 100 as 100, not 1e2", () => {
    expect(formatCanonicalNumber(100)).toBe("100");
  });

  it("writes zero as 0", () => {
    expect(formatCanonicalNumber(0)).toBe("0");
  });

  it("does not leave a trailing decimal point after expansion", () => {
    for (const value of [1e21, 1e-7, 1.5, 100]) {
      expect(formatCanonicalNumber(value).endsWith(".")).toBe(false);
    }
  });
});

describe("non-finite values are rejected, not coerced", () => {
  it("throws on NaN", () => {
    expect(() => formatCanonicalNumber(Number.NaN)).toThrow(RangeError);
  });

  it("throws on Infinity", () => {
    expect(() => formatCanonicalNumber(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("throws on -Infinity", () => {
    expect(() => formatCanonicalNumber(Number.NEGATIVE_INFINITY)).toThrow(RangeError);
  });

  it("names the offending value in the message", () => {
    // JSON.stringify would silently turn all three into null, making a failed
    // computation indistinguishable from an intentional null. The message has
    // to say which one it was.
    expect(() => formatCanonicalNumber(Number.NaN)).toThrow(/NaN is not a finite number/);
    expect(() => formatCanonicalNumber(Number.POSITIVE_INFINITY)).toThrow(
      /Infinity is not a finite number/,
    );
  });
});

describe("negative zero is normalized to 0", () => {
  it("writes -0 as 0, because -0 and 0 are the same number", () => {
    expect(Object.is(-0, 0)).toBe(false);
    expect(formatCanonicalNumber(-0)).toBe("0");
  });

  it("gives -0 and 0 the same text, so they cannot hash differently", () => {
    expect(formatCanonicalNumber(-0)).toBe(formatCanonicalNumber(0));
  });
});

describe("precision is preserved exactly", () => {
  it("serializes 0.1 + 0.2 as whatever the double actually is", () => {
    // 0.30000000000000004, not 0.3. Asserted explicitly so that a future change
    // to the formatter shows up as a visible diff rather than as a silently
    // different hash.
    expect(formatCanonicalNumber(0.1 + 0.2)).toBe("0.30000000000000004");
  });

  it("round-trips Number.MAX_SAFE_INTEGER through parse", () => {
    const text = formatCanonicalNumber(Number.MAX_SAFE_INTEGER);
    expect(text).toBe("9007199254740991");
    expect(Number(text)).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("round-trips Number.MIN_SAFE_INTEGER through parse", () => {
    const text = formatCanonicalNumber(Number.MIN_SAFE_INTEGER);
    expect(text).toBe("-9007199254740991");
    expect(Number(text)).toBe(Number.MIN_SAFE_INTEGER);
  });

  it("round-trips every value through Number() unchanged", () => {
    const values = [1e-7, 1.5e-8, 1e21, 1.234e21, -1e-7, 0.1 + 0.2, 1 / 3, Math.PI];
    for (const value of values) {
      expect(Number(formatCanonicalNumber(value))).toBe(value);
    }
  });
});

describe("the output is always a plain decimal literal", () => {
  it("matches the decimal grammar for a spread of magnitudes", () => {
    const values = [1e-7, -1e-7, 1.5e-8, 1e21, -1e21, 0, 1, -1, 0.5, 1e-6, 1234567890123];
    for (const value of values) {
      expect(formatCanonicalNumber(value)).toMatch(/^-?\d+(\.\d+)?$/);
    }
  });
});
