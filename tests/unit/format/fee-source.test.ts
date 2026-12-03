import { describe, it, expect } from "vitest";

import { FEE_SOURCE_CLAIM, FEE_SOURCE_SHORT } from "../../../core/format/fee-source.js";
import { parseConfig } from "../../../config/parse-config.js";
import { resolveFeeTier } from "../../../adapters/coingecko/mappers/fee-tier.js";
import rawConfig from "../../../config/config.json" with { type: "json" };

/**
 * What the product says about a fee's provenance.
 *
 * The wording is a factual claim, so these tests assert the claim rather than the
 * string: no source may be described as a default, because no venue here has one.
 * Raydium CLMM publishes four tiers, Orca nine ("each fee tier for a token pair
 * operates as a separate pool"), PancakeSwap v3 on Solana seventeen.
 *
 * Sources checked 2026-12-03:
 *   - https://docs.raydium.io/products/clmm/fees
 *   - https://docs.orca.so/liquidity/concepts/ticks-and-fees
 *   - https://docs.pancakeswap.finance/welcome-to-pancakeswap/how-to-guides/get-started-sol/solana-faq
 */

const CONFIG = parseConfig(rawConfig);

describe("no fee source is described as a default", () => {
  for (const [source, claim] of Object.entries(FEE_SOURCE_CLAIM)) {
    it(`does not call ${source} a default`, () => {
      expect(claim.toLowerCase()).not.toContain("default");
    });
  }

  for (const [source, label] of Object.entries(FEE_SOURCE_SHORT)) {
    it(`does not call ${source} a default in the short form`, () => {
      expect(label.toLowerCase()).not.toContain("default");
    });
  }
});

describe("the venue-typical tier says what it is not", () => {
  it("states that it is not the pool's own tier", () => {
    // The number is a starting point from a table, and the user is the only one
    // who knows which of the venue's tiers this pool was created with.
    expect(FEE_SOURCE_CLAIM["dex-default"]).toContain("not your pool's tier");
  });

  it("says it is typical rather than universal", () => {
    expect(FEE_SOURCE_CLAIM["dex-default"]).toContain("typical");
  });

  it("keeps the short form short enough for a table cell", () => {
    // It sits beside a figure in a row; a sentence there breaks the row.
    expect(FEE_SOURCE_SHORT["dex-default"].length).toBeLessThan(
      FEE_SOURCE_CLAIM["dex-default"].length,
    );
  });
});

describe("the measured source claims measurement, and only it does", () => {
  it("says Coingecko measured an api fee", () => {
    expect(FEE_SOURCE_CLAIM.api).toContain("Coingecko");
  });

  it("does not claim measurement for a user-typed fee", () => {
    expect(FEE_SOURCE_CLAIM.user).not.toContain("Coingecko");
    expect(FEE_SOURCE_CLAIM.user).toContain("your input");
  });
});

describe("every DEX id in the tracked snapshots resolves a fee", () => {
  // The three committed snapshots' DEX ids, as the API reports them.
  const TRACKED = ["raydium-clmm", "orca", "pancakeswap-v3-solana"] as const;

  for (const dex of TRACKED) {
    it(`resolves ${dex} to a typical tier or honestly reports none`, () => {
      const result = resolveFeeTier({ raw: null, dex, config: CONFIG.feeTier, override: null });

      if (result === null) {
        // `null` is a legitimate answer: the user types the tier. What must not
        // happen is a number invented at render time.
        expect(CONFIG.feeTier.dexDefaults[dex]).toBeUndefined();
        return;
      }
      expect(result.source).toBe("dex-default");
      expect(result.value).toBe(CONFIG.feeTier.dexDefaults[dex]);
    });
  }

  it("covers both Raydium venues, which are different API ids", () => {
    // A table keyed only by brand name leaves `raydium-clmm` unresolved, and that
    // is the tracked SOL/USDC pool.
    expect(CONFIG.feeTier.dexDefaults["raydium-clmm"]).toBeDefined();
    expect(CONFIG.feeTier.dexDefaults.raydium).toBeDefined();
  });
});
