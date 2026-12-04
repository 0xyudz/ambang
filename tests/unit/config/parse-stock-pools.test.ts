import { describe, expect, it } from "vitest";

import { ConfigError } from "../../../config/config-error.js";
import { parseStockPoolsFile } from "../../../config/parse-stock-pools.js";

/**
 * The lane's list decides which tokenized-stock pools the cron spends quota on.
 *
 * Two properties matter and neither is visible from the JSON alone: a mistyped
 * key must fail loudly rather than being ignored, and an empty lane must be legal
 * while a duplicated address must not be. The first protects the pool addresses,
 * which are unreadable enough that a wrong one would be noticed only after a
 * wasted API call; the second distinguishes "the feature is off" from "the list
 * is broken".
 */

const MU = "13MEx6gjRadJNUdmToaGSzgeWHLH7FzScUQS9Mc5nYF5";
const SPCX = "FjuBy7jjf9DXj9d3R7cHpvcnoFW2iQxf7F7P3vqx4Jza";

function entry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    address: MU,
    label: "MU / USDC (Backpack Securities)",
    issuer: "backpack-securities-ecosystem",
    symbol: "MU",
    ...overrides,
  };
}

function valid(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { pools: [entry()], ...overrides };
}

describe("parseStockPoolsFile", () => {
  it("reads the four keys of an entry", () => {
    const [first] = parseStockPoolsFile(valid()).pools;

    expect(first).toEqual({
      address: MU,
      label: "MU / USDC (Backpack Securities)",
      issuer: "backpack-securities-ecosystem",
      symbol: "MU",
    });
  });

  it("accepts an empty lane", () => {
    // Unlike `pools.json`, an empty lane is a legal configuration: the cron has
    // other pools to record, so this means "the feature is switched off".
    expect(parseStockPoolsFile({ pools: [] }).pools).toHaveLength(0);
  });

  it("refuses a non-object", () => {
    expect(() => parseStockPoolsFile([])).toThrow(ConfigError);
    expect(() => parseStockPoolsFile(null)).toThrow(/must be an object/);
  });

  it("refuses an unknown key", () => {
    expect(() => parseStockPoolsFile({ pools: [], pool: [] })).toThrow(/unknown key/);
  });

  it("refuses a missing key", () => {
    expect(() => parseStockPoolsFile({})).toThrow(/missing key/);
  });

  it("refuses a non-array pools field", () => {
    expect(() => parseStockPoolsFile({ pools: {} })).toThrow(/must be an array/);
  });

  it("refuses a mistyped entry key rather than ignoring it", () => {
    // The whole point of `requireExactKeys`: `"adress"` would otherwise leave the
    // real address undefined and the pool silently unrecordable.
    expect(() =>
      parseStockPoolsFile({ pools: [entry({ adress: MU, address: undefined })] }),
    ).toThrow(/unknown key/);
  });

  it("refuses a non-base58 address", () => {
    expect(() => parseStockPoolsFile({ pools: [entry({ address: "not-an-address" })] })).toThrow(
      /not a base58 Solana address/,
    );
  });

  it("refuses a lower-case symbol", () => {
    // The symbol is rendered beside the pool name, so `mu` and `MU` in one list
    // would look like two different things.
    expect(() => parseStockPoolsFile({ pools: [entry({ symbol: "mu" })] })).toThrow(
      /upper-case ticker/,
    );
  });

  it("refuses a symbol with punctuation", () => {
    expect(() => parseStockPoolsFile({ pools: [entry({ symbol: "MU/USDC" })] })).toThrow(
      /upper-case ticker/,
    );
  });

  it("refuses an empty label", () => {
    expect(() => parseStockPoolsFile({ pools: [entry({ label: "" })] })).toThrow(/non-empty string/);
  });

  it("refuses a duplicate address", () => {
    // Two entries for one pool would spend quota twice on the same snapshot and
    // the second write would be refused as a different file.
    expect(() =>
      parseStockPoolsFile({
        pools: [entry(), entry({ address: MU, symbol: "MU2", label: "again" })],
      }),
    ).toThrow(/appears more than once/);
  });

  it("allows two entries with the same symbol and different addresses", () => {
    // Two issuers can tokenize the same ticker. The issuer and the address are
    // what distinguish them, so the symbol is not a unique key.
    const parsed = parseStockPoolsFile({
      pools: [entry(), entry({ address: SPCX, symbol: "MU" })],
    });

    expect(parsed.pools).toHaveLength(2);
  });
});
