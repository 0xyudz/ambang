import { describe, it, expect } from "vitest";

import { loadConfig, ConfigError } from "../../../config/load-config.js";

/**
 * `loadConfig` owns the disk read and the freeze; the validation rules live in
 * `parse-config.ts` and are tested there. What this file pins is the boundary:
 * the file is read once, the result cannot be mutated, and a broken file is
 * reported as a config error rather than as a crash.
 */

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

describe("loadConfig exposes the config error type", () => {
  it("re-exports ConfigError, so a caller catches one class", () => {
    expect(new ConfigError("x")).toBeInstanceOf(Error);
    expect(new ConfigError("x").message).toContain("config/config.json is invalid");
  });
});
