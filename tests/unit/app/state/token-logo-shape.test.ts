import { describe, it, expect } from "vitest";

import { isPoolPair, isTokenLogo, isTokenLogoFile } from "../../../../app/src/state/token-logo-shape.js";

/**
 * A shape check that accepts a broken record is worse than no check.
 *
 * The failures worth pinning are the ones that would render a *plausible* wrong card:
 * an empty `imageUrl` produces a broken image, a `mint` that is a number silently
 * misses every lookup, and a missing `pools` array turns every card's logos into
 * initials — which looks exactly like the API publishing no artwork.
 */

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SOL = "So11111111111111111111111111111111111111112";
const POOL = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";

function logo(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { mint: SOL, symbol: "SOL", imageUrl: "https://example.test/sol.png", ...overrides };
}

function pair(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { pool: POOL, baseMint: SOL, quoteMint: USDC, ...overrides };
}

function file(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    network: "solana",
    fetchedAt: "2026-12-04T00:00:00.000Z",
    tokens: [logo()],
    pools: [pair()],
    ...overrides,
  };
}

describe("isTokenLogo", () => {
  it("accepts a recorded token", () => {
    expect(isTokenLogo(logo())).toBe(true);
  });

  it("accepts a null symbol, which the API sometimes omits", () => {
    expect(isTokenLogo(logo({ symbol: null }))).toBe(true);
  });

  it("accepts a null image, which means the API published no artwork", () => {
    expect(isTokenLogo(logo({ imageUrl: null }))).toBe(true);
  });

  it("rejects an empty image URL, which would render a broken image", () => {
    expect(isTokenLogo(logo({ imageUrl: "" }))).toBe(false);
  });

  it("rejects an empty mint, which would match no lookup", () => {
    expect(isTokenLogo(logo({ mint: "" }))).toBe(false);
  });

  it("rejects a numeric mint rather than coercing it", () => {
    expect(isTokenLogo(logo({ mint: 7 }))).toBe(false);
  });
});

describe("isPoolPair", () => {
  it("accepts a recorded pair", () => {
    expect(isPoolPair(pair())).toBe(true);
  });

  it("rejects a pair with no quote mint", () => {
    expect(isPoolPair(pair({ quoteMint: undefined }))).toBe(false);
  });

  it("rejects a pair with no pool address", () => {
    expect(isPoolPair(pair({ pool: "" }))).toBe(false);
  });
});

describe("isTokenLogoFile", () => {
  it("accepts a complete record", () => {
    expect(isTokenLogoFile(file())).toBe(true);
  });

  it("accepts an empty record, which a fresh clone has", () => {
    expect(isTokenLogoFile(file({ tokens: [], pools: [] }))).toBe(true);
  });

  it("rejects a record with no pools array, which would blank every logo", () => {
    expect(isTokenLogoFile(file({ pools: undefined }))).toBe(false);
  });

  it("rejects a record with no tokens array", () => {
    expect(isTokenLogoFile(file({ tokens: undefined }))).toBe(false);
  });

  it("rejects a future schema version rather than reading it optimistically", () => {
    expect(isTokenLogoFile(file({ schemaVersion: 2 }))).toBe(false);
  });

  it("rejects a record whose one malformed row would corrupt a single card", () => {
    expect(isTokenLogoFile(file({ tokens: [logo(), logo({ mint: "" })] }))).toBe(false);
  });
});
