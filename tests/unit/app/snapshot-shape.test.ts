import { describe, it, expect } from "vitest";

import {
  isIndexEntry,
  isSnapshot,
} from "../../../app/src/state/snapshot-shape.js";

/**
 * These checks decide whether a file reaches the screen at all. Two failures
 * matter and they are opposites:
 *
 *   - too strict, and a real committed snapshot is refused;
 *   - too loose, and a truncated file reaches `PoolRow` and throws while reading
 *     a field the check claimed to have verified.
 *
 * The "loose" cases below are the important ones. Each removes exactly one field
 * the UI reads, so a check that only inspects `series.day` fails here.
 */

function entry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    pool: "3ucNos4NbumPLZ",
    name: "SOL / USDC",
    dex: "raydium-clmm",
    date: "2026-12-02",
    canonicalHash: "sha256:cf75",
    candles: 216,
    firstTs: 1_777_507_200,
    lastTs: 1_796_083_200,
    ...overrides,
  };
}

function pool(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    address: "3ucNos4NbumPLZ",
    name: "SOL / USDC",
    dex: "raydium-clmm",
    type: "clmm",
    reserveInUsd: "5586527.3295",
    poolCreatedAt: "2026-05-01T00:00:00Z",
    feeTier: null,
    ...overrides,
  };
}

function snapshot(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: "1.0.0",
    network: "solana",
    pool: pool(),
    fetchedAt: "2026-12-02T00:00:00Z",
    provenance: [],
    series: { day: [[1_777_507_200, 82.8, 84.3, 82.1, 82.8, 10_597_522.05]] },
    canonicalHash: "sha256:cf75",
    ...overrides,
  };
}

describe("isIndexEntry", () => {
  it("accepts a real index row", () => {
    expect(isIndexEntry(entry())).toBe(true);
  });

  it("accepts a null DEX, because the index allows it", () => {
    expect(isIndexEntry(entry({ dex: null }))).toBe(true);
  });

  it("accepts null timestamps, which an empty series produces", () => {
    expect(isIndexEntry(entry({ firstTs: null, lastTs: null }))).toBe(true);
  });

  it("rejects a non-object", () => {
    for (const bad of [null, undefined, 3, "row", [entry()]]) {
      expect(isIndexEntry(bad)).toBe(false);
    }
  });

  it("rejects a row missing any field the picker reads", () => {
    const fields = ["pool", "name", "date", "candles", "canonicalHash", "dex", "firstTs", "lastTs"];

    for (const field of fields) {
      const broken = entry();
      delete broken[field];
      expect(isIndexEntry(broken)).toBe(false);
    }
  });

  it("rejects a candle count that arrived as a string", () => {
    expect(isIndexEntry(entry({ candles: "216" }))).toBe(false);
  });
});

describe("isSnapshot", () => {
  it("accepts a real snapshot", () => {
    expect(isSnapshot(snapshot())).toBe(true);
  });

  it("accepts an empty series", () => {
    expect(isSnapshot(snapshot({ series: { day: [] } }))).toBe(true);
  });

  it("accepts a fee tier with a known source", () => {
    const body = snapshot({ pool: pool({ feeTier: { value: 0.003, source: "dex-default" } }) });

    expect(isSnapshot(body)).toBe(true);
  });

  it("rejects a fee tier whose source is not one of the three", () => {
    const body = snapshot({ pool: pool({ feeTier: { value: 0.003, source: "guess" } }) });

    expect(isSnapshot(body)).toBe(false);
  });

  it("rejects a pool type outside clmm, cp and unknown", () => {
    expect(isSnapshot(snapshot({ pool: pool({ type: "stable" }) }))).toBe(false);
  });

  it("rejects a pool missing any field the row reads", () => {
    const fields = ["address", "name", "dex", "type", "reserveInUsd", "poolCreatedAt", "feeTier"];

    for (const field of fields) {
      const broken = pool();
      delete broken[field];
      expect(isSnapshot(snapshot({ pool: broken }))).toBe(false);
    }
  });

  it("rejects a snapshot with no pool at all, which would crash the row", () => {
    const body = snapshot();
    delete body.pool;

    expect(isSnapshot(body)).toBe(false);
  });

  it("rejects a snapshot whose series is not an object", () => {
    expect(isSnapshot(snapshot({ series: [] }))).toBe(false);
    expect(isSnapshot(snapshot({ series: null }))).toBe(false);
  });

  it("rejects a candle that is not six finite numbers", () => {
    expect(isSnapshot(snapshot({ series: { day: [[1, 2, 3, 4, 5]] } }))).toBe(false);
    expect(isSnapshot(snapshot({ series: { day: [[1, 2, 3, 4, 5, "6"]] } }))).toBe(false);
    expect(isSnapshot(snapshot({ series: { day: [[1, 2, 3, 4, 5, Number.NaN]] } }))).toBe(false);
  });

  it("rejects a snapshot without the hash the verifier compares against", () => {
    const body = snapshot();
    delete body.canonicalHash;

    expect(isSnapshot(body)).toBe(false);
  });
});
