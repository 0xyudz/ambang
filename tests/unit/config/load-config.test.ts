import { describe, it, expect } from "vitest";

import { loadConfig, parseConfig, ConfigError } from "../../../config/load-config.js";

/**
 * These tests exist because a validator that only accepts good input has not
 * been shown to reject bad input. Every case below is a specific way the config
 * could rot silently.
 */

const VALID = () => JSON.parse(JSON.stringify(loadConfig()));

describe("parseConfig accepts the shipped config", () => {
  it("parses config/config.json without throwing", () => {
    expect(() => parseConfig(VALID())).not.toThrow();
  });

  it("returns the values that are in the file", () => {
    const config = parseConfig(VALID());
    expect(config.version).toBe("1.0.0");
    expect(config.clamps.lookbackDays.max).toBe(730);
    expect(config.feeTier.dexDefaults.orca).toBe(0.003);
  });

  it("parses the solana section", () => {
    const config = parseConfig(VALID());
    expect(config.solana.memoPrefix).toBe("ambang:v1");
    expect(config.solana.commitment).toBe("confirmed");
  });
});

describe("parseConfig rejects a typo instead of defaulting", () => {
  it("throws when a top-level key is misspelled", () => {
    const raw = VALID();
    raw.clampz = raw.clamps;
    delete raw.clamps;
    expect(() => parseConfig(raw)).toThrow(ConfigError);
    // The unknown key is reported first: it names what the author typed, which
    // is the thing they need to find. "clamps is missing" alone would send them
    // looking for a deletion they never made.
    expect(() => parseConfig(raw)).toThrow(/unknown key\(s\): clampz/);
  });

  it("throws when an unknown top-level key is added", () => {
    const raw = VALID();
    raw.extra = 1;
    expect(() => parseConfig(raw)).toThrow(/unknown key\(s\): extra/);
  });

  it("throws when a nested clamp key is misspelled", () => {
    const raw = VALID();
    raw.clamps.widthPct = { min: 1, mx: 100 };
    expect(() => parseConfig(raw)).toThrow(/unknown key\(s\): mx/);
  });

  it("throws when a number is stored as a string", () => {
    const raw = VALID();
    raw.costs.gasUsd = "0.02";
    expect(() => parseConfig(raw)).toThrow(/costs.gasUsd must be a finite number/);
  });

  it("throws when a number is NaN", () => {
    const raw = VALID();
    raw.costs.swapFee = Number.NaN;
    expect(() => parseConfig(raw)).toThrow(/costs.swapFee must be a finite number/);
  });
});

describe("parseConfig rejects internally inconsistent values", () => {
  it("throws when a clamp has min greater than max", () => {
    const raw = VALID();
    raw.clamps.size = { min: 100, max: 10 };
    expect(() => parseConfig(raw)).toThrow(/min \(100\) is greater than max \(10\)/);
  });

  it("throws when score weights do not sum to 100", () => {
    const raw = VALID();
    raw.score.weights.drawdown = 19;
    expect(() => parseConfig(raw)).toThrow(/must sum to 100, got 99/);
  });

  it("throws when the curve step is zero", () => {
    const raw = VALID();
    raw.curve.stepPct = 0;
    expect(() => parseConfig(raw)).toThrow(/stepPct must be positive/);
  });

  it("throws when the curve range is inverted", () => {
    const raw = VALID();
    raw.curve.minWidthPct = 90;
    raw.curve.maxWidthPct = 10;
    expect(() => parseConfig(raw)).toThrow(/curve\.minWidthPct is greater than curve\.maxWidthPct/);
  });

  it("throws when the DEX defaults table is empty", () => {
    const raw = VALID();
    raw.feeTier.dexDefaults = {};
    expect(() => parseConfig(raw)).toThrow(/must list at least one DEX/);
  });
});

describe("loadConfig freezes the result", () => {
  it("returns a deeply frozen object", () => {
    const config = loadConfig();
    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.clamps)).toBe(true);
    expect(Object.isFrozen(config.feeTier.dexDefaults)).toBe(true);
  });

  it("throws when a caller tries to mutate a nested value", () => {
    const config = loadConfig();
    expect(() => {
      // @ts-expect-error deliberately writing to a frozen config
      config.costs.gasUsd = 999;
    }).toThrow(TypeError);
  });

  it("returns the same instance on every call", () => {
    expect(loadConfig()).toBe(loadConfig());
  });
});
