import { describe, it, expect } from "vitest";

import { isWrapperBasisScan } from "../../../../app/src/state/basis-shape.js";
import { isBasisIndexEntry } from "../../../../app/src/state/basis-index-shape.js";

/**
 * The shape check is the guard between "a committed file" and "a number on screen".
 *
 * The failure it exists to prevent is specific: a scan with quotes but no
 * `minLiquidityUsd` would reach the engine with an undefined floor, every
 * `volumeUsd >= undefined` comparison would be false, and the panel would report "too few
 * quotes" for an asset that had plenty. That is a plausible-looking finding produced
 * entirely by a broken file.
 */

function quote(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    coinId: "micron-technology-backpack-securities",
    symbol: "mu",
    name: "Micron Technology (Backpack Securities)",
    issuerId: "backpack-securities-ecosystem",
    issuerName: "Backpack Securities",
    priceUsd: 716.27,
    volumeUsd: 8_065_956,
    mint: "MUxEsUKSMACyw5fZf68wxf5FLnZVhtU9CwH8uNNGay1",
    ...overrides,
  };
}

function scan(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    network: "solana",
    rwaId: "micron-technology",
    rwaName: "Micron Technology",
    rwaAssetType: "stock",
    fetchedAt: "2026-12-05T02:38:07.063Z",
    minLiquidityUsd: 100_000,
    truncated: false,
    quotes: [quote()],
    skipped: [],
    ...overrides,
  };
}

describe("isWrapperBasisScan accepts a recorded scan", () => {
  it("accepts the shipped shape", () => {
    expect(isWrapperBasisScan(scan())).toBe(true);
  });

  it("accepts a wrapper with no price, because the API publishes those", () => {
    expect(isWrapperBasisScan(scan({ quotes: [quote({ priceUsd: null })] }))).toBe(true);
  });

  it("accepts a wrapper with zero volume, because the floor decides what counts", () => {
    expect(isWrapperBasisScan(scan({ quotes: [quote({ volumeUsd: 0 })] }))).toBe(true);
  });

  it("accepts a wrapper that is not deployed on this network", () => {
    expect(isWrapperBasisScan(scan({ quotes: [quote({ mint: null })] }))).toBe(true);
  });

  it("accepts a wrapper with no issuer", () => {
    expect(isWrapperBasisScan(scan({ quotes: [quote({ issuerId: null, issuerName: null })] }))).toBe(
      true,
    );
  });
});

describe("isWrapperBasisScan rejects a broken scan", () => {
  it("rejects a scan with no liquidity floor", () => {
    // The failure described in the header: without the floor every row renders excluded.
    const broken = scan();
    delete broken.minLiquidityUsd;

    expect(isWrapperBasisScan(broken)).toBe(false);
  });

  it("rejects a non-numeric floor", () => {
    expect(isWrapperBasisScan(scan({ minLiquidityUsd: "100000" }))).toBe(false);
  });

  it("rejects a missing truncated flag", () => {
    expect(isWrapperBasisScan(scan({ truncated: undefined }))).toBe(false);
  });

  it("rejects a scan whose quotes are not an array", () => {
    expect(isWrapperBasisScan(scan({ quotes: {} }))).toBe(false);
  });

  it("rejects a quote with no coin id, because it cannot be priced", () => {
    expect(isWrapperBasisScan(scan({ quotes: [quote({ coinId: "" })] }))).toBe(false);
  });

  it("rejects a negative price, which would corrupt the spread silently", () => {
    expect(isWrapperBasisScan(scan({ quotes: [quote({ priceUsd: -1 })] }))).toBe(false);
  });

  it("rejects a negative volume", () => {
    expect(isWrapperBasisScan(scan({ quotes: [quote({ volumeUsd: -1 })] }))).toBe(false);
  });

  it("rejects a missing rwaId, which would make the file unfindable", () => {
    expect(isWrapperBasisScan(scan({ rwaId: "" }))).toBe(false);
  });

  it("rejects a wrong schema version", () => {
    expect(isWrapperBasisScan(scan({ schemaVersion: 2 }))).toBe(false);
  });

  it("rejects a skipped list that is not strings", () => {
    expect(isWrapperBasisScan(scan({ skipped: [42] }))).toBe(false);
  });

  it("rejects a non-object", () => {
    expect(isWrapperBasisScan(null)).toBe(false);
    expect(isWrapperBasisScan([])).toBe(false);
    expect(isWrapperBasisScan("scan")).toBe(false);
  });
});

describe("isBasisIndexEntry", () => {
  const ENTRY = {
    pool: "13MEx6gjRadJNUdmToaGSzgeWHLH7FzScUQS9Mc5nYF5",
    tokenMint: "MUxEsUKSMACyw5fZf68wxf5FLnZVhtU9CwH8uNNGay1",
    coinId: "micron-technology-backpack-securities",
    rwaId: "micron-technology",
    fetchedAt: "2026-12-05T02:38:07.063Z",
  };

  it("accepts a recorded catalogue row", () => {
    expect(isBasisIndexEntry(ENTRY)).toBe(true);
  });

  it("rejects a row with no rwaId, which would request an undefined file", () => {
    expect(isBasisIndexEntry({ ...ENTRY, rwaId: "" })).toBe(false);
  });

  it("rejects a row with no pool address", () => {
    expect(isBasisIndexEntry({ ...ENTRY, pool: "" })).toBe(false);
  });

  it("rejects a row with no token mint, because the own-wrapper mark needs it", () => {
    expect(isBasisIndexEntry({ ...ENTRY, tokenMint: "" })).toBe(false);
  });

  it("rejects a row with no coin id", () => {
    expect(isBasisIndexEntry({ ...ENTRY, coinId: "" })).toBe(false);
  });

  it("rejects a non-object", () => {
    expect(isBasisIndexEntry(null)).toBe(false);
    expect(isBasisIndexEntry([])).toBe(false);
  });
});
