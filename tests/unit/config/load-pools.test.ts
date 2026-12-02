import { describe, it, expect } from "vitest";

import { parsePoolsFile, loadPoolsFile } from "../../../config/load-pools.js";
import { ConfigError } from "../../../config/config-error.js";

/**
 * `config/pools.json` decides which pools the cron job spends quota on, so a
 * silent mistake here is expensive rather than merely wrong. Every case below
 * is a shape that would otherwise fail later and less clearly: a typo'd key
 * becoming an undefined address, a duplicate becoming a doubled fetch.
 */

const ORCA = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
const RAYDIUM = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";

function valid() {
  return {
    pools: [
      { address: ORCA, label: "Orca SOL/USDC" },
      { address: RAYDIUM, label: "Raydium CLMM SOL/USDC" },
    ],
  };
}

describe("parsePoolsFile", () => {
  it("accepts the committed shape", () => {
    expect(parsePoolsFile(valid()).pools).toHaveLength(2);
  });

  it("keeps labels so the run summary is readable", () => {
    const [first] = parsePoolsFile(valid()).pools;
    expect(first).toEqual({ address: ORCA, label: "Orca SOL/USDC" });
  });

  it("rejects a non-object", () => {
    expect(() => parsePoolsFile([])).toThrow(ConfigError);
    expect(() => parsePoolsFile(null)).toThrow(/must be an object/);
  });

  it("rejects an unknown top-level key", () => {
    expect(() => parsePoolsFile({ pools: [], pool: [] })).toThrow(/unknown key/);
  });

  it("rejects a missing pools key", () => {
    expect(() => parsePoolsFile({})).toThrow(/missing key/);
  });

  it("rejects a non-array pools value", () => {
    expect(() => parsePoolsFile({ pools: {} })).toThrow(/must be an array/);
  });

  it("rejects an empty list, because a no-op run looks like a success", () => {
    expect(() => parsePoolsFile({ pools: [] })).toThrow(/empty/);
  });

  it("rejects an unknown key inside an entry", () => {
    // "adress" would otherwise become an undefined address and surface as a
    // confusing 404 from the API instead of a message naming the typo.
    expect(() =>
      parsePoolsFile({ pools: [{ adress: ORCA, label: "x" }] }),
    ).toThrow(/unknown key/);
  });

  it("names the offending entry index", () => {
    expect(() =>
      parsePoolsFile({ pools: [{ address: ORCA, label: "ok" }, { address: "nope", label: "x" }] }),
    ).toThrow(/pools\.pools\[1\]/);
  });

  it("rejects an address that is not base58", () => {
    expect(() => parsePoolsFile({ pools: [{ address: "0OIl-not-base58", label: "x" }] })).toThrow(
      /not a base58 Solana address/,
    );
  });

  it("rejects an address with a path separator", () => {
    // The address becomes a directory name. A separator would write outside
    // data/snapshots/, where the reader and the index would never find it.
    expect(() =>
      parsePoolsFile({ pools: [{ address: "../etc/passwd", label: "x" }] }),
    ).toThrow(/not a base58 Solana address/);
  });

  it("rejects an empty label", () => {
    expect(() => parsePoolsFile({ pools: [{ address: ORCA, label: "" }] })).toThrow(/label/);
  });

  it("rejects a duplicate address", () => {
    // Two entries would fetch one pool twice and report "ok 2" for one snapshot.
    expect(() =>
      parsePoolsFile({
        pools: [
          { address: ORCA, label: "first" },
          { address: ORCA, label: "second" },
        ],
      }),
    ).toThrow(/more than once/);
  });
});

describe("the committed config/pools.json", () => {
  it("loads and validates", () => {
    const { pools } = loadPoolsFile();
    expect(pools.length).toBeGreaterThanOrEqual(3);
  });

  it("has no duplicate addresses", () => {
    const addresses = loadPoolsFile().pools.map((pool) => pool.address);
    expect(new Set(addresses).size).toBe(addresses.length);
  });

  it("only lists base58 addresses", () => {
    for (const pool of loadPoolsFile().pools) {
      expect(pool.address).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
    }
  });
});
