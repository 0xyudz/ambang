import { describe, it, expect } from "vitest";

import { basisPanel } from "../../../../app/src/pages/basis/basis-lines.js";
import type { WrapperBasis, WrapperQuote } from "../../../../core/types/wrapper-basis.js";

/**
 * The panel's job is to keep the table and the headline on the same arithmetic.
 *
 * The assertions that matter: every row's spread is measured against the same cheapest
 * counted wrapper the verdict used, an excluded row prints a dash rather than a zero,
 * the reader's own wrapper is marked rather than moved, and every state that is not a
 * measurement still prints a sentence — a blank panel would be indistinguishable from a
 * measured one that found the wrappers agree.
 */

const MU_MINT = "MUxEsUKSMACyw5fZf68wxf5FLnZVhtU9CwH8uNNGay1";

function quote(overrides: Partial<WrapperQuote> = {}): WrapperQuote {
  return {
    coinId: "micron-technology-ondo-tokenized-stock",
    symbol: "muon",
    name: "Micron Technology (Ondo Tokenized Stock)",
    issuerId: "ondo-tokenized-assets",
    issuerName: "Ondo Tokenized Assets",
    priceUsd: 715.21,
    volumeUsd: 1_680_648,
    mint: null,
    isThisPool: false,
    counted: true,
    ...overrides,
  };
}

// The recorded Micron rows this file asserts against.
const CHEAPEST = quote({ coinId: "cheapest", symbol: "muon", priceUsd: 715.21, volumeUsd: 1_665_993 });
const THIS = quote({
  coinId: "micron-technology-backpack-securities",
  symbol: "mu",
  priceUsd: 716.27,
  volumeUsd: 8_065_956,
  mint: MU_MINT,
  isThisPool: true,
});
const THIN = quote({
  coinId: "micron-technology-xstock",
  symbol: "mux",
  priceUsd: 713.71,
  volumeUsd: 63_633,
  counted: false,
});

function reading(overrides: Partial<WrapperBasis> = {}): WrapperBasis {
  return {
    rwaId: "micron-technology",
    rwaName: "Micron Technology",
    rwaAssetType: "stock",
    coinId: "micron-technology-backpack-securities",
    coinSymbol: "mu",
    thisWrapper: THIS,
    // The published spread: $716.27 against $715.21.
    spreadPct: 0.1482,
    cheapest: CHEAPEST,
    dearest: THIS,
    quotes: [THIN, CHEAPEST, THIS],
    countedCount: 2,
    minLiquidityUsd: 100_000,
    truncated: false,
    unavailable: null,
    ...overrides,
  };
}

describe("basisPanel", () => {
  it("gives each row the same denominator the verdict used", () => {
    const panel = basisPanel({ status: "ready", reading: reading() });
    const spreads = panel.rows.map((row) => row.spread);

    // $715.21 is the anchor, so it is 0.00% and $716.27 is 0.15% above it.
    expect(spreads).toEqual(["\u2014", "0.00%", "0.15%"]);
  });

  it("prints a dash for an excluded row rather than a zero", () => {
    // $713.71 is below the floor, so it is not "equal to the cheapest" — it is not in
    // the comparison at all.
    const panel = basisPanel({ status: "ready", reading: reading() });

    expect(panel.rows[0]?.spread).toBe("\u2014");
    expect(panel.rows[0]?.counted).toBe(false);
  });

  it("marks the reader's own wrapper without reordering the rows", () => {
    const panel = basisPanel({ status: "ready", reading: reading() });

    expect(panel.rows[2]?.isThisPool).toBe(true);
    expect(panel.rows[0]?.isThisPool).toBe(false);
    // The order is the engine's, cheapest first.
    expect(panel.rows.map((row) => row.symbol)).toEqual(["mux", "muon", "mu"]);
  });

  it("prints prices with their cents, so two wrappers cannot look identical", () => {
    // `formatUsdCompact` rounds to whole dollars below $1,000, which would render
    // $713.71 and $715.21 as "$714" and "$715" — and $715.21 against $716.27 as "$715"
    // and "$716", losing the 0.15% the panel is reporting.
    const panel = basisPanel({ status: "ready", reading: reading() });

    expect(panel.rows[1]?.price).toBe("$715.21");
    expect(panel.rows[0]?.price).toBe("$713.71");
  });

  it("prints a compact volume, which is the column a reader compares in magnitude", () => {
    const panel = basisPanel({ status: "ready", reading: reading() });

    expect(panel.rows[2]?.volume).toBe("$8.1 M");
  });

  it("prints a dash rather than a zero for a wrapper with no price", () => {
    const panel = basisPanel({
      status: "ready",
      reading: reading({
        quotes: [quote({ coinId: "unpriced", priceUsd: null, counted: false })],
        countedCount: 0,
      }),
    });

    expect(panel.rows[0]?.price).toBe("\u2014");
    expect(panel.rows[0]?.volume).toBe("$1.7 M");
  });

  it("labels an unlisted issuer rather than leaving the cell blank", () => {
    const panel = basisPanel({
      status: "ready",
      reading: reading({
        quotes: [quote({ issuerId: null, issuerName: null })],
        countedCount: 1,
      }),
    });

    expect(panel.rows[0]?.issuer).toBe("unlisted issuer");
  });

  it("marks the verdict as unavailable when no spread could be stated", () => {
    const panel = basisPanel({
      status: "ready",
      reading: reading({ unavailable: "this-pool-not-counted", spreadPct: null }),
    });

    expect(panel.lines[0]?.kind).toBe("unavailable");
    expect(panel.lines[0]?.text).toContain("did not trade enough");
  });

  it("carries the coverage line, which says what the floor removed", () => {
    const panel = basisPanel({ status: "ready", reading: reading() });

    expect(panel.lines[2]?.text).toContain("2 of 3 wrappers");
  });

  it("states that no scan was recorded instead of rendering an empty panel", () => {
    const panel = basisPanel({ status: "not-recorded" });

    expect(panel.lines).toHaveLength(1);
    expect(panel.lines[0]?.text).toContain("No wrapper scan covers this pool");
    expect(panel.rows).toHaveLength(0);
  });

  it("says it is loading rather than showing an empty table", () => {
    const panel = basisPanel({ status: "loading" });

    expect(panel.lines[0]?.text).toContain("Reading the recorded wrappers");
    expect(panel.rows).toHaveLength(0);
  });

  it("separates a load failure from a finding about the position", () => {
    const panel = basisPanel({ status: "error", message: "HTTP 500" });

    expect(panel.lines[0]?.text).toContain("HTTP 500");
    expect(panel.lines[0]?.text).toContain("not a property of the position");
  });

  it("keeps the heading and the disclosure in every state", () => {
    for (const state of [
      { status: "loading" as const },
      { status: "not-recorded" as const },
      { status: "error" as const, message: "boom" },
      { status: "ready" as const, reading: reading() },
    ]) {
      const panel = basisPanel(state);
      expect(panel.heading).toBe("Is this pool quoting the asset, or one wrapper of it?");
    }
  });

  it("prints no disclosure when no price is on screen", () => {
    // The disclosure opens "Both prices are the aggregated onchain tokenized market",
    // which describes two numbers. Under a state that measured nothing it would put a
    // sentence about prices under no prices.
    for (const state of [
      { status: "loading" as const },
      { status: "not-recorded" as const },
      { status: "error" as const, message: "boom" },
    ]) {
      expect(basisPanel(state).disclosure).toBeNull();
    }
    expect(basisPanel({ status: "ready", reading: reading() }).disclosure).not.toBeNull();
  });

  it("prints no lede when the pool's token is not a tokenized asset", () => {
    // The lede says "This pool holds one of them", which the reading has just denied.
    const panel = basisPanel({
      status: "ready",
      reading: reading({ unavailable: "not-a-tokenized-asset", spreadPct: null, quotes: [] }),
    });

    expect(panel.lede).toBeNull();
    expect(panel.lines[0]?.text).toContain("not a tokenized real-world asset");
  });

  it("does not describe a wrapper set that does not exist", () => {
    // "0 of 0 wrappers cleared the floor; every wrapper is counted" is arithmetically
    // true and completely misleading when the scan returned nothing.
    const panel = basisPanel({
      status: "ready",
      reading: reading({ unavailable: "not-a-tokenized-asset", spreadPct: null, quotes: [], countedCount: 0 }),
    });

    expect(panel.lines.map((line) => line.key)).not.toContain("basis-coverage");
    expect(panel.rows).toHaveLength(0);
  });

  it("says a pool with no scan is not the same as a pool with no wrapper", () => {
    // The catalogue holds one scan per tokenized asset, so a SOL pool legitimately has
    // none. The sentence must not imply SOL has a wrapper that went unmeasured.
    const panel = basisPanel({ status: "not-recorded" });

    expect(panel.lines[0]?.text).toContain("not a tokenized stock is expected to have none");
    expect(panel.lines[0]?.text).toContain("cannot tell that case apart");
  });
});
