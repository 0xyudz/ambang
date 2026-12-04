import { describe, it, expect } from "vitest";

import { isExitIndexEntry } from "../../../../app/src/state/exit-index-shape.js";
import { isExitScan } from "../../../../app/src/state/exit-shape.js";

/**
 * A shape check that accepts a broken file is worse than no check: the panel would
 * then compute a share from a partial market and print it with the same confidence as
 * a measured one.
 *
 * The assertions pin the two fields whose absence would produce a *plausible wrong
 * answer* rather than a visible failure: a route with no mint would classify as
 * volatile and shrink the denominator, and a catalogue row with no token would request
 * `/data/exit/undefined.json` and report "no scan recorded" for a pool that has one.
 */

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SKHY = "SKHYhSjuRWHgikq8eRKbtBbpABgJSkd7ytQV14i9EQ3";

function scan(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    network: "solana",
    tokenMint: SKHY,
    tokenSymbol: "SKHY",
    fetchedAt: "2026-12-04T00:00:00.000Z",
    stableMints: { [USDC]: "USDC" },
    truncated: true,
    routes: [
      {
        poolAddress: "PoolA",
        dex: "meteora",
        poolName: "SKHY / USDC",
        reserveUsd: 100,
        baseMint: SKHY,
        quoteMint: USDC,
        baseSymbol: "SKHY",
        quoteSymbol: "USDC",
      },
    ],
    skipped: [],
    ...overrides,
  };
}

describe("isExitScan", () => {
  it("accepts a complete scan", () => {
    expect(isExitScan(scan())).toBe(true);
  });

  it("rejects a scan with no stable list, which would classify every route as volatile", () => {
    expect(isExitScan(scan({ stableMints: undefined }))).toBe(false);
  });

  it("rejects a route with no counterparty mint", () => {
    const broken = scan({
      routes: [{ ...(scan().routes as Record<string, unknown>[])[0], quoteMint: undefined }],
    });
    expect(isExitScan(broken)).toBe(false);
  });

  it("rejects a negative or non-finite reserve rather than corrupting the sum", () => {
    const base = (scan().routes as Record<string, unknown>[])[0]!;
    expect(isExitScan(scan({ routes: [{ ...base, reserveUsd: -1 }] }))).toBe(false);
    expect(isExitScan(scan({ routes: [{ ...base, reserveUsd: Number.NaN }] }))).toBe(false);
  });

  it("accepts a zero reserve, which a pool can legitimately report", () => {
    const base = (scan().routes as Record<string, unknown>[])[0]!;
    expect(isExitScan(scan({ routes: [{ ...base, reserveUsd: 0 }] }))).toBe(true);
  });

  it("rejects a null token symbol only when it is neither null nor a string", () => {
    expect(isExitScan(scan({ tokenSymbol: null }))).toBe(true);
    expect(isExitScan(scan({ tokenSymbol: 7 }))).toBe(false);
  });

  it("rejects a missing truncated flag, since the share's status depends on it", () => {
    expect(isExitScan(scan({ truncated: undefined }))).toBe(false);
  });
});

describe("isExitIndexEntry", () => {
  const entry = {
    pool: "DPAU7wDyMXDgNAfzQYMfyNqmTjzcoRsSPA2LeGH71hgi",
    tokenMint: SKHY,
    tokenSymbol: "SKHY",
    truncated: true,
    fetchedAt: "2026-12-04T00:00:00.000Z",
  };

  it("accepts a complete row", () => {
    expect(isExitIndexEntry(entry)).toBe(true);
  });

  it("rejects a row with no token mint, which would request a nonexistent file", () => {
    expect(isExitIndexEntry({ ...entry, tokenMint: "" })).toBe(false);
  });

  it("rejects a row with no pool address", () => {
    expect(isExitIndexEntry({ ...entry, pool: "" })).toBe(false);
  });

  it("rejects a non-boolean truncated flag", () => {
    expect(isExitIndexEntry({ ...entry, truncated: "true" })).toBe(false);
  });
});
