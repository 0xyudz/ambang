import { describe, it, expect } from "vitest";

import {
  APP_CONFIG,
  buildFieldSpecs,
  buildParams,
  fieldBounds,
  fieldDisplayBounds,
  modelFor,
  readField,
} from "../../../../app/src/pages/configurator/param-fields.js";

/**
 * The form's validation is the engine's validation, or it is a lie.
 *
 * Every case here exists because a copy of the clamps in the UI would drift from
 * `core/validation/clamps.ts` the first time a bound changed, and the drift would
 * be invisible: the form would accept a value the engine then rejects, and the
 * user would see a crash instead of a message.
 *
 * The messages are asserted by their content, not their exact wording, because
 * the wording is copy and the bound is the fact.
 */

describe("readField uses the engine's clamps", () => {
  it("accepts a value inside the configured bounds", () => {
    expect(readField("widthPct", "10")).toEqual({ value: 10, error: null });
    expect(readField("size", "1000")).toEqual({ value: 1000, error: null });
    expect(readField("lookbackDays", "90")).toEqual({ value: 90, error: null });
  });

  it("rejects a width below the configured minimum and names the bound", () => {
    const read = readField("widthPct", "0");

    expect(read.value).toBeNull();
    expect(read.error).toBe("Width must be between 1% and 99%.");
  });

  it("rejects a width above the configured maximum", () => {
    // 99, not 100: the engine cannot build a range from a 100% half-width, so the
    // form stops one step earlier than the config clamp does.
    expect(readField("widthPct", "100").error).toBe("Width must be between 1% and 99%.");
    expect(readField("widthPct", "101").error).toBe("Width must be between 1% and 99%.");
  });

  it("accepts the exact boundaries, because a bound is inclusive", () => {
    expect(readField("widthPct", "1")).toEqual({ value: 1, error: null });
    expect(readField("widthPct", "99")).toEqual({ value: 99, error: null });
  });

  it("rejects a size below the configured minimum with a formatted message", () => {
    const read = readField("size", "5");

    expect(read.value).toBeNull();
    expect(read.error).toContain("$10");
    expect(read.error).toContain("$10,000,000");
  });

  it("rejects a lookback below the configured minimum", () => {
    expect(readField("lookbackDays", "3").error).toBe("Lookback must be between 7 and 730 days.");
  });

  it("reports an empty field as required rather than as zero", () => {
    // `Number("")` is 0, and 0 is a real (invalid) size. Reporting it as "must be
    // between" would tell the user they typed something they did not.
    expect(readField("size", "")).toEqual({ value: null, error: "Position size is required." });
    expect(readField("size", "   ").error).toBe("Position size is required.");
  });

  it("rejects text that is not a number", () => {
    expect(readField("size", "abc").error).toBe("Position size must be a number.");
    expect(readField("widthPct", "1e").error).toBe("Width must be a number.");
  });

  it("converts the fee from percent on screen to a fraction for the engine", () => {
    // 0.3 on screen is 0.003 in SimParams. A form that stored 0.3 would compute a
    // fee a hundred times too large and every number on the result page would be
    // wrong in the same direction.
    expect(readField("feeTier", "0.3")).toEqual({ value: 0.003, error: null });
    expect(readField("feeTier", "1")).toEqual({ value: 0.01, error: null });
  });

  it("states the fee bound in percent, the unit the user is typing in", () => {
    const read = readField("feeTier", "11");

    expect(read.value).toBeNull();
    expect(read.error).toBe("Fee tier must be between 0% and 10%.");
  });

  it("accepts a zero fee, which is a real tier on some venues", () => {
    expect(readField("feeTier", "0")).toEqual({ value: 0, error: null });
  });
});

describe("buildFieldSpecs takes its bounds from config", () => {
  it("reads every bound from the shipped configuration", () => {
    const specs = buildFieldSpecs(APP_CONFIG);

    expect(specs.size.bounds).toEqual(APP_CONFIG.clamps.size);
    expect(specs.lookbackDays.bounds).toEqual(APP_CONFIG.clamps.lookbackDays);
    expect(specs.feeTier.bounds).toEqual(APP_CONFIG.clamps.feeTier);
  });

  it("caps the width at the widest value the engine can build a range from", () => {
    // The config allows 100; `computeBounds` refuses 100. A form that offered it
    // crashed the page during render, so the form's bound is the intersection.
    expect(buildFieldSpecs(APP_CONFIG).widthPct.bounds).toEqual({ min: 1, max: 99 });
    expect(APP_CONFIG.clamps.widthPct.max).toBe(100);
  });

  it("follows a tightened config instead of a hardcoded number", () => {
    const tightened = {
      ...APP_CONFIG,
      clamps: { ...APP_CONFIG.clamps, widthPct: { min: 5, max: 20 } },
    };
    const specs = buildFieldSpecs(tightened);

    expect(specs.widthPct.bounds).toEqual({ min: 5, max: 20 });
  });
});

describe("buildParams refuses a partial form", () => {
  const values = { size: 1000, widthPct: 10, lookbackDays: 90, feeTier: 0.003 };

  it("builds a full SimParams when every field is readable", () => {
    const params = buildParams({ values, includeCosts: true, model: "clmm" });

    expect(params).not.toBeNull();
    expect(params!.size).toBe(1000);
    expect(params!.feeTier).toBe(0.003);
    expect(params!.includeCosts).toBe(true);
  });

  it("takes gas and the swap fraction from config and the deposit model", () => {
    const params = buildParams({ values, includeCosts: true, model: "clmm" })!;

    expect(params.gasUsd).toBe(APP_CONFIG.costs.gasUsd);
    expect(params.swappedFraction).toBe(0.5);
  });

  it("returns null while any field is unreadable", () => {
    for (const field of ["size", "widthPct", "lookbackDays", "feeTier"] as const) {
      expect(buildParams({ values: { ...values, [field]: null }, includeCosts: true, model: "cp" }))
        .toBeNull();
    }
  });

  it("carries the cost toggle through unchanged, because it is a choice", () => {
    const params = buildParams({ values, includeCosts: false, model: "clmm" })!;

    expect(params.includeCosts).toBe(false);
  });
});

describe("fieldBounds feeds the input's own min and max", () => {
  it("returns the same bound the clamp enforces, per field", () => {
    // A `<input type="number">` with a hand-typed `min` is a second definition of
    // the limit. These come from the same spec the validator calls.
    expect(fieldBounds("size")).toEqual(APP_CONFIG.clamps.size);
    expect(fieldBounds("lookbackDays")).toEqual(APP_CONFIG.clamps.lookbackDays);
    expect(fieldBounds("feeTier")).toEqual(APP_CONFIG.clamps.feeTier);
    expect(fieldBounds("widthPct")).toEqual({ min: 1, max: 99 });
  });

  it("hands the fee bound back as a fraction, the unit the clamp uses", () => {
    // `fieldDisplayBounds` multiplies this by 100. Doing that here would make the
    // field's bound and the validator's bound different numbers.
    expect(fieldBounds("feeTier").max).toBe(0.1);
  });
});

describe("fieldDisplayBounds converts only the field that needs it", () => {
  it("converts the fee from a fraction to the percent the input renders", () => {
    expect(fieldDisplayBounds("feeTier")).toEqual({ min: 0, max: 10 });
  });

  it("leaves the other three in engine units, which is what they render", () => {
    expect(fieldDisplayBounds("size")).toEqual(APP_CONFIG.clamps.size);
    expect(fieldDisplayBounds("lookbackDays")).toEqual(APP_CONFIG.clamps.lookbackDays);
    expect(fieldDisplayBounds("widthPct")).toEqual({ min: 1, max: 99 });
  });

  it("follows a changed fee clamp instead of returning a literal 10", () => {
    // The conversion has to be arithmetic on the spec, not a constant. A config
    // that widened the fee cap must widen the field with it.
    expect(APP_CONFIG.clamps.feeTier.max).toBe(0.1);
    expect(fieldDisplayBounds("feeTier").max).toBe(APP_CONFIG.clamps.feeTier.max * 100);
  });
});

describe("modelFor picks the curve from the venue", () => {
  it("uses the concentrated model on a CLMM pool", () => {
    expect(modelFor("clmm")).toBe("clmm");
  });

  it("uses the constant-product model on a CP pool", () => {
    expect(modelFor("cp")).toBe("cp");
  });

  it("falls back to constant product on an unknown venue", () => {
    // `selectModel` flags this as conservative, so the result page can say so.
    // Guessing `clmm` would silently change every IL number.
    expect(modelFor("unknown")).toBe("cp");
  });
});
