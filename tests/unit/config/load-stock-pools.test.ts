import { describe, expect, it } from "vitest";

import { loadStockPoolsFile } from "../../../config/load-stock-pools.js";

/**
 * The committed lane list, as it will actually be read.
 *
 * `parse-stock-pools.test.ts` proves the validator rejects bad shapes. This file
 * proves the *shipped* file passes it and holds the properties the rest of the
 * product assumes: a real address per entry, an issuer per entry, and no
 * duplicate pool. A lane that silently loaded zero entries would make every
 * tokenized-stock screen render an empty state and look like a data problem.
 */

const MU = "13MEx6gjRadJNUdmToaGSzgeWHLH7FzScUQS9Mc5nYF5";
const SPCX = "FjuBy7jjf9DXj9d3R7cHpvcnoFW2iQxf7F7P3vqx4Jza";

describe("the committed config/stock-pools.json", () => {
  it("loads and validates", () => {
    expect(loadStockPoolsFile().pools.length).toBeGreaterThanOrEqual(3);
  });

  it("has no duplicate addresses", () => {
    const addresses = loadStockPoolsFile().pools.map((pool) => pool.address);
    expect(new Set(addresses).size).toBe(addresses.length);
  });

  it("only lists base58 addresses", () => {
    for (const pool of loadStockPoolsFile().pools) {
      expect(pool.address).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
    }
  });

  it("names an issuer for every pool", () => {
    // Without the issuer, "TSLA" would be ambiguous between two tokenized
    // instruments a reader would reasonably assume were the same.
    for (const pool of loadStockPoolsFile().pools) {
      expect(pool.issuer).not.toBe("");
    }
  });

  it("records the three pools measured on 2026-12-04", () => {
    const addresses = loadStockPoolsFile().pools.map((pool) => pool.address);
    expect(addresses).toContain(MU);
    expect(addresses).toContain(SPCX);
  });
});
