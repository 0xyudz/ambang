import { describe, it, expect } from "vitest";

import { prefillFeeTier } from "../../../app/src/state/fee-prefill.js";
import { APP_CONFIG } from "../../../app/src/state/app-config.js";
import type { Snapshot } from "../../../core/types/snapshot.js";

/**
 * The fee a screen shows for a pool, and why it is resolved at read time.
 *
 * A committed snapshot records what the API said, and for every Solana pool
 * sampled that was `null`. That `null` is inside the hashed payload, so it is
 * frozen evidence: rewriting it would invalidate the hash that makes the file
 * worth trusting. The pre-fill therefore happens here, from the same config table
 * the snapshot builder used.
 */

function snapshot(overrides: {
  feeTier?: Snapshot["pool"]["feeTier"];
  dex?: string | null;
}): Snapshot {
  return {
    schemaVersion: "1.0.0",
    network: "solana",
    pool: {
      address: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
      name: "SOL / USDC",
      dex: overrides.dex === undefined ? "raydium-clmm" : overrides.dex,
      type: "clmm",
      reserveInUsd: "5586527.3295",
      poolCreatedAt: "2026-05-01T00:00:00Z",
      feeTier: overrides.feeTier === undefined ? null : overrides.feeTier,
    },
    fetchedAt: "2026-12-02T00:00:00Z",
    provenance: [],
    series: { day: [] },
    canonicalHash: "sha256:cf75",
  };
}

describe("prefillFeeTier", () => {
  it("uses the recorded fee when the snapshot has one", () => {
    // A measurement outranks a table, and the value here is deliberately one the
    // config table does not contain: if the recorded fee were ignored, the
    // fallback would answer 0.0025 instead of this 0.0005 and the test would pass
    // only by coincidence.
    const recorded = { value: 0.0005, source: "api" } as const;

    expect(prefillFeeTier(snapshot({ feeTier: recorded }))).toEqual({
      value: 0.0005,
      source: "api",
    });
  });

  it("resolves the tracked Raydium pool even though its snapshot recorded null", () => {
    // The measured defect: the config gained a `raydium-clmm` entry and this pool
    // still rendered `fee tier —`, because its snapshot was written before the
    // entry existed and the field is hashed.
    expect(prefillFeeTier(snapshot({ feeTier: null }))).toEqual({
      value: 0.0025,
      source: "dex-default",
    });
  });

  it("returns null for PancakeSwap, whose tier is pair-specific and unrecorded", () => {
    // Seventeen published tiers and no measurement for this pool: a number here
    // would be indistinguishable from a measured fee.
    expect(prefillFeeTier(snapshot({ feeTier: null, dex: "pancakeswap-v3-solana" }))).toBeNull();
  });

  it("never invents a number for an unknown venue", () => {
    expect(prefillFeeTier(snapshot({ feeTier: null, dex: "some-new-dex" }))).toBeNull();
    expect(prefillFeeTier(snapshot({ feeTier: null, dex: null }))).toBeNull();
  });

  it("reads the shipped config, so every tracked venue resolves or honestly does not", () => {
    // Pinned against `config/config.json` rather than a fixture: the point of the
    // pre-fill is that it follows the shipped table.
    for (const dex of ["raydium-clmm", "orca", "pancakeswap-v3-solana"]) {
      const fee = prefillFeeTier(snapshot({ feeTier: null, dex }));
      if (fee === null) {
        expect(APP_CONFIG.feeTier.dexDefaults[dex]).toBeUndefined();
        continue;
      }
      expect(fee.source).toBe("dex-default");
      expect(fee.value).toBe(APP_CONFIG.feeTier.dexDefaults[dex]);
    }
  });

  it("does not treat a recorded zero as missing", () => {
    const zero = { value: 0, source: "api" } as const;

    expect(prefillFeeTier(snapshot({ feeTier: zero }))).toEqual(zero);
  });
});
