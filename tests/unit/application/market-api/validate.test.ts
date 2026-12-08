import { describe, it, expect } from "vitest";

import {
  MAX_QUERY_LENGTH,
  MAX_SEARCH_PAGES,
  checkMethod,
  checkNetwork,
  checkPages,
  checkPoolAddress,
  checkQuery,
} from "../../../../application/market-api/validate.js";

/**
 * Validation is the boundary between an untrusted client and a metered upstream.
 *
 * Each case below is a way a caller could otherwise reach CoinGecko with
 * something this bridge did not intend: a network it does not serve, a string
 * that would alter the upstream path, a query that is really a URL, or a page
 * count that multiplies the request into a thousand calls. A validator nobody has
 * shown to reject anything is a validator that accepts everything.
 */

const VALID_POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";

describe("checkNetwork", () => {
  it("accepts solana", () => {
    expect(checkNetwork("solana")).toEqual({ ok: true, value: "solana" });
  });

  it("refuses a network this build does not serve", () => {
    const result = checkNetwork("ethereum");

    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.status).toBe(400);
  });

  it("refuses a missing network rather than defaulting to solana", () => {
    expect(checkNetwork(null).ok).toBe(false);
    expect(checkNetwork("").ok).toBe(false);
  });

  it("names the supported set without echoing the input", () => {
    const result = checkNetwork("<script>alert(1)</script>");

    expect(result.ok ? "" : result.error).toContain("solana");
    expect(result.ok ? "" : result.error).not.toContain("script");
  });
});

describe("checkPoolAddress", () => {
  it("accepts a real Solana pool address", () => {
    expect(checkPoolAddress(VALID_POOL)).toEqual({ ok: true, value: VALID_POOL });
  });

  it("refuses an address that could alter the upstream path", () => {
    for (const hostile of ["../coins/list", "a/b", "a?b=1", "a%2Fb", "a b"]) {
      expect(checkPoolAddress(hostile).ok).toBe(false);
    }
  });

  it("refuses a base58 string that is too short to be an address", () => {
    expect(checkPoolAddress("3ucNos4NbumPLZNWztqGHNF").ok).toBe(false);
  });

  it("refuses an empty or absent address", () => {
    expect(checkPoolAddress("").ok).toBe(false);
    expect(checkPoolAddress(null).ok).toBe(false);
  });
});

describe("checkQuery", () => {
  it("trims surrounding whitespace", () => {
    expect(checkQuery("  SOL/USDC  ")).toEqual({ ok: true, value: "SOL/USDC" });
  });

  it("refuses a blank query", () => {
    expect(checkQuery("   ").ok).toBe(false);
    expect(checkQuery(null).ok).toBe(false);
  });

  it("refuses a query past the length bound", () => {
    expect(checkQuery("a".repeat(MAX_QUERY_LENGTH + 1)).ok).toBe(false);
    expect(checkQuery("a".repeat(MAX_QUERY_LENGTH)).ok).toBe(true);
  });

  it("refuses control characters", () => {
    expect(checkQuery("SOL\u0000USDC").ok).toBe(false);
    expect(checkQuery("SOL\nUSDC").ok).toBe(false);
  });
});

describe("checkPages", () => {
  it("defaults an absent page count to one page", () => {
    expect(checkPages(null)).toEqual({ ok: true, value: 1 });
    expect(checkPages("")).toEqual({ ok: true, value: 1 });
  });

  it("refuses a page count past the ceiling rather than clamping it silently", () => {
    const result = checkPages(String(MAX_SEARCH_PAGES + 1));

    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.status).toBe(400);
  });

  it("refuses a non-integer, zero, or negative page count", () => {
    for (const bad of ["abc", "1.5", "0", "-1", "NaN", "Infinity"]) {
      expect(checkPages(bad).ok).toBe(false);
    }
  });

  it("accepts a page count inside the ceiling", () => {
    expect(checkPages("2")).toEqual({ ok: true, value: 2 });
  });
});

describe("checkMethod", () => {
  it("accepts GET", () => {
    expect(checkMethod("GET")).toEqual({ ok: true, value: "GET" });
  });

  it("refuses every other method with 405", () => {
    for (const method of ["POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS", undefined]) {
      const result = checkMethod(method);
      expect(result.ok).toBe(false);
      expect(result.ok ? 0 : result.status).toBe(405);
    }
  });
});
