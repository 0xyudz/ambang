import { describe, it, expect } from "vitest";

import { typicalTier } from "../../../core/fee/typical-tier.js";

/**
 * The venue-typical tier, and the three ways it must refuse to answer.
 *
 * This lookup runs twice over the same data: once when a snapshot is written and
 * once when a screen pre-fills a form. If the two could disagree, a pool could
 * show one fee on the list and simulate with another.
 */

const CONFIG = { dexDefaults: { orca: 0.003, "raydium-clmm": 0.0025 } };

describe("typicalTier", () => {
  it("returns the configured fraction and names it as a typical tier", () => {
    expect(typicalTier("orca", CONFIG)).toEqual({ value: 0.003, source: "dex-default" });
  });

  it("keys on the Coingecko DEX id, not on a venue's brand name", () => {
    // `raydium` (constant product) and `raydium-clmm` (concentrated) are different
    // API ids. A table keyed by brand name leaves the tracked CLMM pool unresolved.
    expect(typicalTier("raydium-clmm", CONFIG)?.value).toBe(0.0025);
    expect(typicalTier("raydium", CONFIG)).toBeNull();
  });

  it("returns null for a venue with no recorded tier, rather than inventing one", () => {
    expect(typicalTier("pancakeswap-v3-solana", CONFIG)).toBeNull();
  });

  it("returns null when the pool has no DEX at all", () => {
    expect(typicalTier(null, CONFIG)).toBeNull();
  });

  it("rejects a configured value that is not a usable fraction", () => {
    // A negative, a NaN or a string in config would otherwise reach the engine as
    // a fee. `null` makes the field ask the user instead.
    for (const bad of [-0.003, Number.NaN, Number.POSITIVE_INFINITY, "0.003" as unknown as number]) {
      expect(typicalTier("orca", { dexDefaults: { orca: bad } })).toBeNull();
    }
  });

  it("keeps a configured zero, because a zero-fee pool is a real pool", () => {
    // `0` is a measured value, not a missing one. Treating it as absent would
    // replace a real zero with a guess.
    expect(typicalTier("orca", { dexDefaults: { orca: 0 } })).toEqual({
      value: 0,
      source: "dex-default",
    });
  });
});
