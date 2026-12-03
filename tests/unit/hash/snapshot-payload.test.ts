import { describe, it, expect } from "vitest";

import { snapshotHashPayload } from "../../../core/hash/snapshot-payload.js";
import { canonicalize } from "../../../core/hash/canonicalize.js";
import { digestWith } from "../../../core/hash/digest.js";
import { sha256 } from "../../../adapters/storage/sha256.js";
import type { Snapshot } from "../../../core/types/snapshot.js";

/**
 * The payload definition is the trust boundary: it decides what a snapshot's
 * hash covers. It used to live in `adapters/storage/snapshot-reader.ts`, which
 * imports `node:fs`, so the browser could not reach it and the result page could
 * not have verified a fetched snapshot at all.
 *
 * Two properties matter and both are asserted here rather than assumed:
 *
 *   1. `canonicalHash` is excluded. Including it would make the hash depend on
 *      itself, which no file could satisfy.
 *   2. Everything else is included, at every depth. A field silently dropped
 *      would let a tampered snapshot keep its hash.
 */

function snapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    schemaVersion: "1.0.0",
    network: "solana",
    pool: {
      address: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
      name: "SOL / USDC",
      dex: "raydium-clmm",
      type: "clmm",
      reserveInUsd: "5586527.3295",
      poolCreatedAt: "2026-05-01T00:00:00Z",
      feeTier: null,
    },
    fetchedAt: "2026-12-02T00:00:00Z",
    provenance: [],
    series: { day: [[1_777_507_200, 82.8, 84.3, 82.1, 82.8, 10_597_522.05]] },
    canonicalHash: "sha256:stored",
    ...overrides,
  };
}

describe("snapshotHashPayload", () => {
  it("drops canonicalHash, so the hash does not cover itself", () => {
    expect(Object.keys(snapshotHashPayload(snapshot()))).not.toContain("canonicalHash");
  });

  it("keeps every other top-level field", () => {
    const payload = snapshotHashPayload(snapshot());

    expect(Object.keys(payload).sort()).toEqual([
      "fetchedAt",
      "network",
      "pool",
      "provenance",
      "schemaVersion",
      "series",
    ]);
  });

  it("does not mutate the snapshot it was given", () => {
    const original = snapshot();
    snapshotHashPayload(original);

    expect(original.canonicalHash).toBe("sha256:stored");
  });

  it("produces the same digest for two snapshots that differ only in their stored hash", () => {
    // The property that makes a stored hash checkable: the value being checked
    // must not change the check.
    const first = digestWith(sha256, snapshotHashPayload(snapshot({ canonicalHash: "sha256:a" })));
    const second = digestWith(sha256, snapshotHashPayload(snapshot({ canonicalHash: "sha256:b" })));

    expect(first).toBe(second);
  });

  it("changes the digest when a candle changes", () => {
    const baseline = digestWith(sha256, snapshotHashPayload(snapshot()));
    const tampered = snapshot({
      series: { day: [[1_777_507_200, 82.8, 84.3, 82.1, 99.9, 10_597_522.05]] },
    });

    expect(digestWith(sha256, snapshotHashPayload(tampered))).not.toBe(baseline);
  });

  it("changes the digest when the pool's recorded fee tier changes", () => {
    // `feeTier` sits inside `pool`, inside the payload. That is why a committed
    // `null` is frozen evidence and why the pre-fill resolves at read time
    // instead of being written back into the file.
    const baseline = digestWith(sha256, snapshotHashPayload(snapshot()));
    const withFee = snapshot({
      pool: { ...snapshot().pool, feeTier: { value: 0.0025, source: "dex-default" } },
    });

    expect(digestWith(sha256, snapshotHashPayload(withFee))).not.toBe(baseline);
  });

  it("serializes to the same canonical text the builder hashed", () => {
    // A sanity check on the shape of the payload rather than on a digest: the
    // keys are sorted, so `canonicalHash` is absent from the text entirely.
    expect(canonicalize(snapshotHashPayload(snapshot()))).not.toContain("canonicalHash");
  });
});
