import { describe, it, expect } from "vitest";

import { parseWrapperBasis } from "../../../config/parse-wrapper-basis.js";
import { ConfigError } from "../../../config/config-error.js";
import { parseConfig } from "../../../config/parse-config.js";
import { loadConfig } from "../../../config/load-config.js";

/**
 * The floor decides which wrappers count, so a validator that only accepts good input
 * has not been shown to reject bad input.
 *
 * The case that matters most is zero: `minLiquidityUsd: 0` reads like "no filter", but it
 * would readmit the wrapper whose 24-hour volume was `$0` — the row that exists
 * precisely because a price with no trading behind it is not a quote. A zero floor is a
 * disabled filter, not an absent one, and disabling it by typo is the failure this check
 * removes.
 */

function shipped(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(loadConfig())) as Record<string, unknown>;
}

describe("parseWrapperBasis accepts the shipped section", () => {
  it("parses the section from config/config.json", () => {
    const config = parseConfig(shipped());

    expect(config.wrapperBasis.minLiquidityUsd).toBe(100_000);
  });

  it("accepts a floor above every observed volume", () => {
    // A legitimate configuration: the feature then reports that nothing qualified, which
    // is a sentence rather than an error.
    expect(parseWrapperBasis({ minLiquidityUsd: 10_000_000 })).toEqual({
      minLiquidityUsd: 10_000_000,
    });
  });
});

describe("parseWrapperBasis rejects a broken section", () => {
  it("rejects a floor of zero, which would disable the filter", () => {
    expect(() => parseWrapperBasis({ minLiquidityUsd: 0 })).toThrow(ConfigError);
  });

  it("says why zero is rejected, not only that it is", () => {
    expect(() => parseWrapperBasis({ minLiquidityUsd: 0 })).toThrow(/disables the filter/);
  });

  it("rejects a negative floor", () => {
    expect(() => parseWrapperBasis({ minLiquidityUsd: -1 })).toThrow(ConfigError);
  });

  it("rejects a non-numeric floor", () => {
    expect(() => parseWrapperBasis({ minLiquidityUsd: "100000" })).toThrow(ConfigError);
  });

  it("rejects a missing floor rather than defaulting one", () => {
    expect(() => parseWrapperBasis({})).toThrow(ConfigError);
  });

  it("rejects a non-object section", () => {
    expect(() => parseWrapperBasis(null)).toThrow(ConfigError);
    expect(() => parseWrapperBasis([])).toThrow(ConfigError);
  });

  it("rejects an unknown key, which is a typo that would be silently ignored", () => {
    expect(() => parseWrapperBasis({ minLiquidityUsd: 100_000, minLiquidity: 100_000 })).toThrow(
      ConfigError,
    );
  });

  it("rejects a config file with no wrapperBasis section", () => {
    const raw = shipped();
    delete raw.wrapperBasis;

    expect(() => parseConfig(raw)).toThrow(ConfigError);
  });
});
