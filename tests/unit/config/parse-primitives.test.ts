import { describe, it, expect } from "vitest";

import { ConfigError } from "../../../config/config-error.js";
import {
  isRecord,
  requireClamp,
  requireExactKeys,
  requireNumber,
  requireRecord,
  requireString,
} from "../../../config/parse-primitives.js";

/**
 * The primitives decide whether a config error is locatable. A message that
 * says "invalid number" without naming the key sends the reader hunting through
 * a 60-line JSON file.
 */

describe("isRecord", () => {
  it("accepts a plain object", () => {
    expect(isRecord({ a: 1 })).toBe(true);
  });

  it("rejects arrays, null, and primitives", () => {
    expect(isRecord([])).toBe(false);
    expect(isRecord(null)).toBe(false);
    expect(isRecord("x")).toBe(false);
    expect(isRecord(3)).toBe(false);
  });
});

describe("requireRecord", () => {
  it("returns the record when it is one", () => {
    expect(requireRecord({ a: 1 }, "x")).toEqual({ a: 1 });
  });

  it("names the path when the value is not an object", () => {
    expect(() => requireRecord([], "costs")).toThrow("costs must be an object");
  });
});

describe("requireNumber", () => {
  it("accepts finite numbers including zero and negatives", () => {
    expect(requireNumber(0, "x")).toBe(0);
    expect(requireNumber(-1.5, "x")).toBe(-1.5);
  });

  it("rejects a numeric string, naming the value it got", () => {
    expect(() => requireNumber("0.02", "costs.gasUsd")).toThrow(
      'costs.gasUsd must be a finite number, got "0.02"',
    );
  });

  it("rejects NaN and Infinity", () => {
    expect(() => requireNumber(Number.NaN, "x")).toThrow(ConfigError);
    expect(() => requireNumber(Number.POSITIVE_INFINITY, "x")).toThrow(ConfigError);
  });
});

describe("requireString", () => {
  it("accepts a non-empty string", () => {
    expect(requireString("1.0.0", "version")).toBe("1.0.0");
  });

  it("rejects an empty string", () => {
    expect(() => requireString("", "version")).toThrow("version must be a non-empty string");
  });

  it("rejects a number", () => {
    expect(() => requireString(1, "version")).toThrow(ConfigError);
  });
});

describe("requireExactKeys", () => {
  it("passes when keys match exactly", () => {
    expect(() => requireExactKeys({ min: 1, max: 2 }, ["min", "max"], "clamp")).not.toThrow();
  });

  it("reports the unknown key the author actually typed", () => {
    expect(() => requireExactKeys({ min: 1, mx: 2 }, ["min", "max"], "clamp")).toThrow(
      "clamp has unknown key(s): mx",
    );
  });

  it("reports a missing key", () => {
    expect(() => requireExactKeys({ min: 1 }, ["min", "max"], "clamp")).toThrow(
      "clamp is missing key(s): max",
    );
  });

  it("reports both kinds of problem in one message when both exist", () => {
    expect(() => requireExactKeys({ mn: 1, mx: 2 }, ["min", "max"], "clamp")).toThrow(
      /unknown key\(s\): mn, mx/,
    );
  });
});

describe("requireClamp", () => {
  it("returns min and max when ordered correctly", () => {
    expect(requireClamp({ min: 1, max: 100 }, "clamps.widthPct")).toEqual({ min: 1, max: 100 });
  });

  it("allows min equal to max", () => {
    expect(requireClamp({ min: 5, max: 5 }, "c")).toEqual({ min: 5, max: 5 });
  });

  it("rejects an inverted range and states both numbers", () => {
    expect(() => requireClamp({ min: 100, max: 10 }, "clamps.size")).toThrow(
      "clamps.size: min (100) is greater than max (10)",
    );
  });

  it("rejects extra keys inside a clamp", () => {
    expect(() => requireClamp({ min: 1, max: 2, step: 3 }, "c")).toThrow(/unknown key\(s\): step/);
  });
});
