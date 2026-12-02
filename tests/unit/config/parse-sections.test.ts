import { describe, it, expect } from "vitest";

import { loadConfig } from "../../../config/load-config.js";
import {
  parseClamps,
  parseCosts,
  parseCurve,
  parseFeeTier,
  parseQuota,
  parseRolling,
  parseScore,
  parseTvlBand,
} from "../../../config/parse-sections.js";

/**
 * Each section parser is tested against the shipped config and against one
 * deliberate corruption. The corruption cases matter more: a parser that only
 * accepts valid input has not been shown to reject anything.
 */

const SHIPPED = () => JSON.parse(JSON.stringify(loadConfig()));

describe("parseFeeTier", () => {
  it("reads the documented DEX defaults", () => {
    const parsed = parseFeeTier(SHIPPED().feeTier);
    expect(parsed.dexDefaults.orca).toBe(0.003);
    expect(parsed.dexDefaults.raydium).toBe(0.0025);
  });

  it("rejects an empty DEX table", () => {
    expect(() => parseFeeTier({ dexDefaults: {}, min: 0, max: 0.1 })).toThrow(
      /must list at least one DEX/,
    );
  });

  it("rejects a non-numeric DEX default, naming the DEX", () => {
    expect(() => parseFeeTier({ dexDefaults: { orca: "0.3" }, min: 0, max: 0.1 })).toThrow(
      /feeTier\.dexDefaults\.orca/,
    );
  });
});

describe("parseCosts", () => {
  it("reads every cost field", () => {
    const parsed = parseCosts(SHIPPED().costs);
    expect(parsed.swapFee).toBe(0.0025);
    expect(parsed.slippageCoefficient).toBe(0.5);
  });

  it("rejects a missing cost field", () => {
    const raw = SHIPPED().costs;
    delete raw.gasUsd;
    expect(() => parseCosts(raw)).toThrow(/costs is missing key\(s\): gasUsd/);
  });
});

describe("parseClamps", () => {
  it("reads all six clamps", () => {
    const parsed = parseClamps(SHIPPED().clamps);
    expect(Object.keys(parsed)).toHaveLength(6);
    expect(parsed.lookbackDays.max).toBe(730);
  });

  it("rejects an inverted clamp", () => {
    const raw = SHIPPED().clamps;
    raw.gasUsd = { min: 100, max: 0 };
    expect(() => parseClamps(raw)).toThrow(/clamps\.gasUsd: min \(100\) is greater than max \(0\)/);
  });
});

describe("parseScore", () => {
  it("accepts weights that sum to 100", () => {
    const parsed = parseScore(SHIPPED().score);
    expect(parsed.weights.timeInRange).toBe(35);
    expect(parsed.bands.safe).toBe(70);
  });

  it("rejects weights that do not sum to 100, stating the total", () => {
    const raw = SHIPPED().score;
    raw.weights.timeInRange = 40;
    expect(() => parseScore(raw)).toThrow(/must sum to 100, got 105/);
  });
});

describe("parseCurve", () => {
  it("reads the sweep settings", () => {
    const parsed = parseCurve(SHIPPED().curve);
    expect(parsed.stepPct).toBe(1);
    expect(parsed.plateauTolerance).toBe(0.01);
  });

  it("rejects a zero step, which would loop forever", () => {
    expect(() => parseCurve({ ...SHIPPED().curve, stepPct: 0 })).toThrow(
      /stepPct must be positive/,
    );
  });
});

describe("parseRolling", () => {
  it("reads the horizon and minimum entry count", () => {
    const parsed = parseRolling(SHIPPED().rolling);
    expect(parsed.horizonDays).toBe(30);
    expect(parsed.minEntryDates).toBe(10);
  });

  it("rejects a string where a number belongs", () => {
    expect(() => parseRolling({ horizonDays: "30", minEntryDates: 10 })).toThrow(
      /rolling\.horizonDays must be a finite number/,
    );
  });
});

describe("parseTvlBand", () => {
  it("reads the band factors", () => {
    const parsed = parseTvlBand(SHIPPED().tvlBand);
    expect(parsed.lowFactor).toBe(0.5);
    expect(parsed.highFactor).toBe(2);
  });

  it("rejects a missing factor", () => {
    expect(() => parseTvlBand({ lowFactor: 0.5 })).toThrow(/tvlBand is missing key\(s\): highFactor/);
  });
});

describe("parseQuota", () => {
  it("reads the call budget", () => {
    const parsed = parseQuota(SHIPPED().quota);
    expect(parsed.maxCallsPerRun).toBe(400);
    expect(parsed.requestsPerSecond).toBe(5);
  });

  it("rejects an unknown quota key", () => {
    expect(() => parseQuota({ maxCallsPerRun: 400, requestsPerSecond: 5, burst: 9 })).toThrow(
      /unknown key\(s\): burst/,
    );
  });
});
