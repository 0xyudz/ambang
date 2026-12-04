import { describe, it, expect } from "vitest";

import { parseExitDependency } from "../../../config/parse-exit-dependency.js";

/**
 * The stable list is a lookup table, so a malformed key does not throw at runtime —
 * it silently stops matching, which inflates every share. These assertions pin the
 * load-time rejection that turns that into a startup error.
 */

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

describe("parseExitDependency", () => {
  it("accepts a well-formed section", () => {
    const parsed = parseExitDependency({ stableMints: { [USDC]: "USDC" }, maxPages: 4 });
    expect(parsed.stableMints[USDC]).toBe("USDC");
    expect(parsed.maxPages).toBe(4);
  });

  it("rejects a mint that is not base58", () => {
    expect(() =>
      parseExitDependency({ stableMints: { "not-a-mint": "USDC" }, maxPages: 4 }),
    ).toThrow(/not a base58 mint address/);
  });

  it("rejects an empty stable list, because no route could ever be classified", () => {
    expect(() => parseExitDependency({ stableMints: {}, maxPages: 4 })).toThrow(
      /at least one stablecoin/,
    );
  });

  it("rejects a non-positive maxPages", () => {
    expect(() => parseExitDependency({ stableMints: { [USDC]: "USDC" }, maxPages: 0 })).toThrow(
      /positive integer/,
    );
    expect(() => parseExitDependency({ stableMints: { [USDC]: "USDC" }, maxPages: 2.5 })).toThrow(
      /positive integer/,
    );
  });

  it("rejects an unknown key, so a typo cannot be ignored", () => {
    expect(() =>
      parseExitDependency({ stableMints: { [USDC]: "USDC" }, maxPages: 4, maxPage: 4 }),
    ).toThrow(/unknown key/);
  });

  it("rejects a missing key", () => {
    expect(() => parseExitDependency({ stableMints: { [USDC]: "USDC" } })).toThrow(/missing key/);
  });

  it("rejects an empty symbol, which would render as a blank label", () => {
    expect(() => parseExitDependency({ stableMints: { [USDC]: "" }, maxPages: 4 })).toThrow(
      /non-empty string/,
    );
  });
});
