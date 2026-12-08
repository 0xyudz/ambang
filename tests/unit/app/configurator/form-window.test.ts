import { describe, it, expect } from "vitest";

import { lookbackOf, widthPctOf } from "../../../../app/src/pages/configurator/form-window.js";
import type { SimulationParamsState } from "../../../../app/src/pages/configurator/useSimulationParams.js";
import type { FieldName } from "../../../../app/src/pages/configurator/param-fields.js";

/**
 * The two raw-field readers, which are the only place a typed string becomes a number.
 *
 * ## Why an empty field is the interesting case
 *
 * `Number("")` is `0`, and `Number("abc")` is `NaN`. Both are wrong as a window: a zero
 * lookback slices an empty array and a `NaN` width makes every derived figure `NaN` while
 * still looking like a number in a table. The two readers exist so that "the user cleared
 * the field" reaches `isUsableWindow` as an impossible window rather than as a legal one,
 * and the refusal sentence is printed instead of a figure computed from nothing.
 *
 * ## Why the lookback becomes infinity rather than zero
 *
 * `slice(length - 0)` is the whole array, which would describe a window the reader did not
 * ask for. Infinity fails `lookbackDays <= candles.length` and so reaches the same refusal
 * a non-numeric field deserves.
 */

function form(overrides: Partial<Record<FieldName, string>> = {}): SimulationParamsState {
  const raw: Record<FieldName, string> = {
    size: "1000",
    widthPct: "10",
    lookbackDays: "90",
    feeTier: "0.25",
    ...overrides,
  };

  return {
    fields: {
      size: { raw: raw.size, error: null },
      widthPct: { raw: raw.widthPct, error: null },
      lookbackDays: { raw: raw.lookbackDays, error: null },
      feeTier: { raw: raw.feeTier, error: null },
    },
    setField: () => undefined,
    includeCosts: true,
    setIncludeCosts: () => undefined,
    params: null,
    blocker: null,
    feeTierDraft: null,
  };
}

describe("widthPctOf", () => {
  it("reads the typed half-width as a number", () => {
    expect(widthPctOf(form({ widthPct: "12.5" }))).toBe(12.5);
  });

  it("tolerates surrounding whitespace, which a paste brings", () => {
    expect(widthPctOf(form({ widthPct: "  10  " }))).toBe(10);
  });

  it("returns NaN rather than 0 for an empty field", () => {
    // 0 would be a width the engine refuses with a different sentence ("must be between
    // 1% and 100%"), which would describe a value the reader never typed.
    expect(Number.isNaN(widthPctOf(form({ widthPct: "" })))).toBe(true);
  });

  it("returns NaN for a non-numeric field", () => {
    expect(Number.isNaN(widthPctOf(form({ widthPct: "wide" })))).toBe(true);
  });
});

describe("lookbackOf", () => {
  it("reads the typed lookback as a number", () => {
    expect(lookbackOf(form({ lookbackDays: "120" }))).toBe(120);
  });

  it("returns infinity for an empty field, so the window is refused not emptied", () => {
    expect(lookbackOf(form({ lookbackDays: "" }))).toBe(Number.POSITIVE_INFINITY);
  });

  it("returns infinity for a non-numeric field", () => {
    expect(lookbackOf(form({ lookbackDays: "ninety" }))).toBe(Number.POSITIVE_INFINITY);
  });

  it("passes a zero through, so the clamp's own sentence is the one printed", () => {
    // Zero is a number the reader can act on ("at least 7"), unlike a cleared field. The
    // reader must not swallow it into the impossible-window case.
    expect(lookbackOf(form({ lookbackDays: "0" }))).toBe(0);
  });

  it("does not clamp a value above the configured maximum, which is not its job", () => {
    // The form's clamp reports the bound; this reader only parses. A silent clamp here
    // would make the field's message disagree with the value it previewed.
    expect(lookbackOf(form({ lookbackDays: "9000" }))).toBe(9000);
  });
});
