import { describe, it, expect } from "vitest";

import { parseReserve, sliceWindow } from "../../../core/engine/window.js";
import type { Candle } from "../../../core/types/candle.js";

/**
 * Two boundary helpers, and the reason each exists rather than being inlined.
 *
 * `sliceWindow` is the only place that decides which candles a simulation saw.
 * `parseReserve` is a thin wrapper over `readReserve`, kept for the callers that
 * only need a number. The distinction between a measured zero and an unreadable
 * field lives in `reserve.ts` and is tested there; what these tests pin is that the
 * wrapper did not drift away from it.
 */

/** A candle whose close is its index, so a window is readable in a failure. */
function candle(index: number): Candle {
  return [1_700_000_000 + index * 86_400, index, index, index, index, 1_000];
}

function series(length: number): readonly Candle[] {
  return Array.from({ length }, (_, index) => candle(index));
}

describe("sliceWindow", () => {
  it("returns exactly the requested number of candles", () => {
    expect(sliceWindow(series(100), 90)).toHaveLength(90);
  });

  it("takes the last candles, not the first", () => {
    // The window ends at the snapshot's final candle, because the question is
    // about the period leading up to now.
    const sliced = sliceWindow(series(100), 10);

    expect(sliced[0]![0]).toBe(candle(90)[0]);
    expect(sliced.at(-1)![0]).toBe(candle(99)[0]);
  });

  it("returns the whole series when the request equals its length", () => {
    expect(sliceWindow(series(50), 50)).toHaveLength(50);
  });

  it("returns a new array, so a caller cannot mutate the snapshot", () => {
    const source = series(20);
    const sliced = sliceWindow(source, 5);

    expect(sliced).not.toBe(source);
  });

  it("does not mutate the source", () => {
    const source = series(20);
    const before = source.length;

    sliceWindow(source, 5);

    expect(source).toHaveLength(before);
    expect(source[0]![0]).toBe(candle(0)[0]);
  });

  it("throws when the snapshot is shorter, naming both numbers", () => {
    // Both numbers matter: "requested 300" alone does not tell the caller
    // whether the request was wrong or the snapshot was shallow. The unit is
    // candles, because that is what the parameter counts — it equals days only
    // on a daily series.
    expect(() => sliceWindow(series(216), 300)).toThrow(
      "Requested 300 candles but snapshot has 216.",
    );
  });

  it("throws RangeError, not a generic Error", () => {
    expect(() => sliceWindow(series(10), 11)).toThrow(RangeError);
  });

  it("throws on an empty series for any positive request", () => {
    expect(() => sliceWindow([], 1)).toThrow(/snapshot has 0/);
  });
});

describe("parseReserve", () => {
  it("parses the string the API actually sends", () => {
    // Real value from the committed Raydium snapshot.
    expect(parseReserve("5586527.3295")).toBe(5586527.3295);
  });

  it("parses an integer string", () => {
    expect(parseReserve("1000000")).toBe(1_000_000);
  });

  it("parses zero, which is a real measurement of an empty pool", () => {
    expect(parseReserve("0")).toBe(0);
  });

  it("returns 0 for an unparseable string rather than NaN", () => {
    // `NaN` would propagate into the share and poison every fee figure with a
    // silent NaN instead of an obvious warning condition.
    expect(parseReserve("")).toBe(0);
    expect(parseReserve("not a number")).toBe(0);
    expect(parseReserve("—")).toBe(0);
  });

  it("collapses an unreadable field and a measured zero into the same 0, which is why the engine uses readReserve", () => {
    // This is the limitation of the wrapper, stated as a test: a caller that has to
    // distinguish "the API said zero" from "nobody could read the field" must use
    // `readReserve`, and the engine does. Pinned so the wrapper is not quietly
    // promoted back into the fee path.
    expect(parseReserve("")).toBe(parseReserve("0"));
  });

  it("returns 0 for a negative reserve, which is not a measurement", () => {
    expect(parseReserve("-1")).toBe(0);
  });

  it("returns 0 for Infinity, which cannot be divided by", () => {
    expect(parseReserve("Infinity")).toBe(0);
  });

  it("never returns NaN for any input", () => {
    for (const raw of ["", "abc", "-5", "Infinity", "NaN", "1e400", " 42 "]) {
      expect(Number.isNaN(parseReserve(raw))).toBe(false);
    }
  });

  it("tolerates surrounding whitespace", () => {
    expect(parseReserve("  1234.5  ")).toBe(1234.5);
  });
});
