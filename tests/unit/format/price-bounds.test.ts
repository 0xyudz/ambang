import { describe, it, expect } from "vitest";

import { assertBounds, assertPrice } from "../../../core/format/price-bounds.js";

/**
 * Two guards, shared by every formatter that quotes a price or a range.
 *
 * They are tested apart from the lines that use them because their contract is
 * the interesting part: they **throw** rather than degrade. A formatter that
 * rendered `—` for an unusable bound would be hiding a bug in the arithmetic that
 * produced it, and the sentence it would otherwise print is a sentence that means
 * nothing — `against $110.00–$90.00` is not a range, and `0.00` is not a price.
 *
 * The boundaries are the point of a guard: exactly zero, exactly equal bounds, and
 * the two non-finite values that arrive from a division that went wrong.
 */

describe("assertBounds", () => {
  it("accepts an ordered pair of positive prices", () => {
    expect(() => assertBounds({ lower: 93.70865052742805, upper: 114.53279508907873 })).not.toThrow();
  });

  it("refuses a range whose lower bound is above its upper bound", () => {
    // The failure this exists for: a formatter printing `against $110.00–$90.00`,
    // which reads as a range and is not one.
    expect(() => assertBounds({ lower: 110, upper: 90 })).toThrow(/finite, positive and ordered/);
  });

  it("refuses equal bounds, because a range of one price is not a range", () => {
    expect(() => assertBounds({ lower: 100, upper: 100 })).toThrow(RangeError);
  });

  it("refuses a zero lower bound", () => {
    // A 100% half-width produces a lower bound of zero. `computeBounds` refuses
    // that width, so reaching here means something upstream broke, and the guard
    // says so rather than printing `$0.00–$200.00`.
    expect(() => assertBounds({ lower: 0, upper: 90 })).toThrow(/finite, positive and ordered/);
  });

  it("refuses a negative lower bound", () => {
    expect(() => assertBounds({ lower: -1, upper: 90 })).toThrow(RangeError);
  });

  it("refuses a non-finite bound", () => {
    expect(() => assertBounds({ lower: Number.NaN, upper: 90 })).toThrow(RangeError);
    expect(() => assertBounds({ lower: 90, upper: Number.POSITIVE_INFINITY })).toThrow(RangeError);
  });

  it("names the pair it was given, so the message points at the bug", () => {
    expect(() => assertBounds({ lower: 110, upper: 90 })).toThrow(/\[110, 90\]/);
  });
});

describe("assertPrice", () => {
  it("accepts any positive finite price", () => {
    expect(() => assertPrice(104.12072280825339, "entry price")).not.toThrow();
    expect(() => assertPrice(0.000001, "spot price")).not.toThrow();
  });

  it("refuses zero, which is what a failed division returns", () => {
    expect(() => assertPrice(0, "entry price")).toThrow(/positive finite number/);
  });

  it("refuses a negative price", () => {
    expect(() => assertPrice(-5, "spot price")).toThrow(RangeError);
  });

  it("refuses NaN, because every comparison against it is false", () => {
    expect(() => assertPrice(Number.NaN, "entry price")).toThrow(RangeError);
  });

  it("refuses infinity", () => {
    expect(() => assertPrice(Number.POSITIVE_INFINITY, "spot price")).toThrow(RangeError);
  });

  it("names which price was wrong, since the two can fail independently", () => {
    // A message that only said "price" would leave the reader guessing which of
    // the two numbers in the line to look at.
    expect(() => assertPrice(0, "entry price")).toThrow(/entry price/);
    expect(() => assertPrice(0, "spot price")).toThrow(/spot price/);
  });
});
