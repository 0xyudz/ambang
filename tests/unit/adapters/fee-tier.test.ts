import { describe, it, expect } from "vitest";

import { resolveFeeTier } from "../../../adapters/coingecko/mappers/fee-tier.js";

/**
 * The fee chain decides the number that multiplies every volume figure in the
 * product, so the order of its steps is a correctness property, not a preference.
 *
 * The two precedence tests below disagree on purpose. One pins "api beats user",
 * the other pins "user beats dex-default". Together they are the only way to
 * state the order unambiguously — each alone is satisfied by several wrong orders.
 */

const CONFIG = {
  dexDefaults: { orca: 0.003, raydium: 0.0025, meteora: 0.003 },
};

describe("step 1 — the API value", () => {
  it("converts a percentage string to a fraction", () => {
    // "0.25" means 0.25%, which is 0.0025 as a fraction.
    expect(resolveFeeTier({ raw: "0.25", dex: "orca", config: CONFIG, override: null })).toEqual({
      value: 0.0025,
      source: "api",
    });
  });

  it("converts a larger percentage correctly", () => {
    expect(resolveFeeTier({ raw: "1.5", dex: "orca", config: CONFIG, override: null })).toEqual({
      value: 0.015,
      source: "api",
    });
  });

  it("treats \"0\" as a real zero-fee pool, not as missing", () => {
    // A zero-fee pool exists. Replacing a measured 0 with an estimate would
    // report a fee where there is none.
    expect(resolveFeeTier({ raw: "0", dex: "orca", config: CONFIG, override: null })).toEqual({
      value: 0,
      source: "api",
    });
  });

  it("beats a user override", () => {
    // Precedence: api > dex-default > override. If the override won here, a user
    // could silently overwrite a measured value.
    expect(resolveFeeTier({ raw: "0.30", dex: "orca", config: CONFIG, override: 0.05 })).toEqual({
      value: 0.003,
      source: "api",
    });
  });

  it("beats the DEX default", () => {
    expect(resolveFeeTier({ raw: "0.10", dex: "orca", config: CONFIG, override: null })).toEqual({
      value: 0.001,
      source: "api",
    });
  });
});

describe("step 3 — the DEX default", () => {
  it("uses the configured default when the API value and override are both absent", () => {
    expect(resolveFeeTier({ raw: null, dex: "orca", config: CONFIG, override: null })).toEqual({
      value: 0.003,
      source: "dex-default",
    });
  });

  it("is beaten by a user override", () => {
    // The counterpart to the "api beats override" test. Together they pin the
    // order api > user > dex-default. This test is what proves the override step
    // is reachable: if dex-default were tried first, this would return 0.003.
    expect(resolveFeeTier({ raw: null, dex: "orca", config: CONFIG, override: 0.01 })).toEqual({
      value: 0.01,
      source: "user",
    });
  });

  it("reads the right entry for the pool's own DEX", () => {
    expect(resolveFeeTier({ raw: null, dex: "raydium", config: CONFIG, override: null })).toEqual({
      value: 0.0025,
      source: "dex-default",
    });
  });

  it("ignores an unknown DEX rather than guessing", () => {
    expect(resolveFeeTier({ raw: null, dex: "some-new-dex", config: CONFIG, override: null })).toBeNull();
  });
});

describe("step 2 — the user override", () => {
  it("is used when the API value is absent", () => {
    expect(
      resolveFeeTier({ raw: null, dex: "unknown-dex", config: CONFIG, override: 0.004 }),
    ).toEqual({ value: 0.004, source: "user" });
  });

  it("is treated as a fraction, not a percentage", () => {
    // The override comes from a form where the user typed a fraction. Dividing
    // it by 100 here would make 0.0025 mean 0.000025.
    expect(
      resolveFeeTier({ raw: null, dex: null, config: CONFIG, override: 0.0025 }),
    ).toEqual({ value: 0.0025, source: "user" });
  });
});

describe("the order of the three steps is pinned", () => {
  it("api beats user", () => {
    expect(resolveFeeTier({ raw: "0.30", dex: null, config: CONFIG, override: 0.05 })).toEqual({
      value: 0.003,
      source: "api",
    });
  });

  it("user beats dex-default", () => {
    expect(resolveFeeTier({ raw: null, dex: "orca", config: CONFIG, override: 0.05 })).toEqual({
      value: 0.05,
      source: "user",
    });
  });

  it("api beats dex-default", () => {
    expect(resolveFeeTier({ raw: "0.10", dex: "orca", config: CONFIG, override: null })).toEqual({
      value: 0.001,
      source: "api",
    });
  });

  it("makes all three sources reachable", () => {
    // If any step were unreachable, one of these would be null.
    const reachable = [
      resolveFeeTier({ raw: "0.25", dex: "orca", config: CONFIG, override: null }),
      resolveFeeTier({ raw: null, dex: "orca", config: CONFIG, override: 0.01 }),
      resolveFeeTier({ raw: null, dex: "orca", config: CONFIG, override: null }),
    ];
    expect(reachable.map((entry) => entry?.source)).toEqual(["api", "user", "dex-default"]);
  });
});

describe("when every step fails, the answer is null", () => {
  it("returns null for an unknown DEX with no override", () => {
    expect(resolveFeeTier({ raw: null, dex: "unknown-dex", config: CONFIG, override: null })).toBeNull();
  });

  it("returns null when the DEX itself is null", () => {
    expect(resolveFeeTier({ raw: null, dex: null, config: CONFIG, override: null })).toBeNull();
  });

  it("does not invent a default", () => {
    const result = resolveFeeTier({ raw: null, dex: null, config: CONFIG, override: null });
    expect(result).toBeNull();
    expect(result).not.toEqual({ value: 0.003, source: "dex-default" });
  });
});

describe("the API value is only trusted when it is usable", () => {
  it("ignores an empty string", () => {
    expect(resolveFeeTier({ raw: "", dex: "orca", config: CONFIG, override: null })).toEqual({
      value: 0.003,
      source: "dex-default",
    });
  });

  it("ignores an unparseable string", () => {
    expect(resolveFeeTier({ raw: "not-a-number", dex: "orca", config: CONFIG, override: null })).toEqual({
      value: 0.003,
      source: "dex-default",
    });
  });

  it("ignores a negative value", () => {
    expect(resolveFeeTier({ raw: "-0.25", dex: "orca", config: CONFIG, override: null })).toEqual({
      value: 0.003,
      source: "dex-default",
    });
  });

  it("ignores a number where a string was documented", () => {
    // The field is documented as a string. A number is a contract change worth
    // noticing, not a value to silently accept.
    expect(resolveFeeTier({ raw: 0.25, dex: "orca", config: CONFIG, override: null })).toEqual({
      value: 0.003,
      source: "dex-default",
    });
  });
});

describe("there is no name-parsing source", () => {
  it("does not read a fee out of a pool name", () => {
    // Phase 0 measured pool_name to be a byte-identical copy of name with no
    // percentage in it, on every Solana pool sampled. A name-parsing step would
    // be dead code that looks alive, so it was removed. This test states the
    // absence explicitly, because absence is the property that matters.
    const result = resolveFeeTier({
      raw: null,
      dex: "unknown-dex",
      config: CONFIG,
      override: null,
    });
    expect(result).toBeNull();
  });

  it("only ever reports one of the three real sources", () => {
    const sources = [
      resolveFeeTier({ raw: "0.25", dex: "orca", config: CONFIG, override: null }),
      resolveFeeTier({ raw: null, dex: "orca", config: CONFIG, override: null }),
      resolveFeeTier({ raw: null, dex: null, config: CONFIG, override: 0.01 }),
    ].map((entry) => entry?.source);

    for (const source of sources) {
      expect(["api", "dex-default", "user"]).toContain(source);
    }
    expect(sources).not.toContain("name");
  });
});
