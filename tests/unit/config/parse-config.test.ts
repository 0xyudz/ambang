import { describe, it, expect } from "vitest";

import { parseConfig } from "../../../config/parse-config.js";
import { ConfigError } from "../../../config/config-error.js";
import { loadConfig } from "../../../config/load-config.js";

/**
 * These tests exist because a validator that only accepts good input has not
 * been shown to reject bad input. Every case below is a specific way the config
 * could rot silently.
 *
 * `parseConfig` has no Node import, so the browser runs this same validator. That
 * is why the cases live here rather than in `load-config.test.ts`: the rules are
 * one definition with two callers, and the tests follow the rules.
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

  it("keys the fee table by Coingecko DEX id, so both Raydium venues resolve", () => {
    // `raydium` is the constant-product venue and `raydium-clmm` the concentrated
    // one; the API reports the latter for the tracked SOL/USDC pool. A table with
    // only the brand name left that pool with no fee at all — measured in session
    // 19, where 2 of 3 pools rendered `fee tier —`.
    const { dexDefaults } = parseConfig(VALID()).feeTier;

    expect(dexDefaults["raydium-clmm"]).toBe(0.0025);
    expect(dexDefaults.raydium).toBe(0.0025);
  });

  it("parses the solana section", () => {
    const config = parseConfig(VALID());
    expect(config.solana.memoPrefix).toBe("ambang:v1");
    expect(config.solana.commitment).toBe("confirmed");
  });

  it("produces the same clamps the browser needs to validate a form", () => {
    // The configurator reads this object directly, so a field it expects must
    // survive the parse. A clamp missing here would make the UI accept a value
    // the engine then rejects.
    const { clamps } = parseConfig(VALID());

    expect(clamps.widthPct).toEqual({ min: 1, max: 100 });
    expect(clamps.size).toEqual({ min: 10, max: 10_000_000 });
    expect(clamps.feeTier).toEqual({ min: 0, max: 0.1 });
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
