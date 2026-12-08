import { describe, it, expect } from "vitest";
import { classifySearchIntent, matchesIntent } from "../../../app/src/pages/discover/search-intent.js";

describe("searchIntent: query classification", () => {
  describe("classifySearchIntent", () => {
    it("classifies network names", () => {
      expect(classifySearchIntent("Solana")).toEqual({ type: "network", network: "solana" });
      expect(classifySearchIntent("solana")).toEqual({ type: "network", network: "solana" });
      expect(classifySearchIntent("Ethereum")).toEqual({ type: "network", network: "ethereum" });
    });

    it("classifies token tickers", () => {
      expect(classifySearchIntent("SOL")).toEqual({ type: "ticker", ticker: "SOL" });
      expect(classifySearchIntent("JUP")).toEqual({ type: "ticker", ticker: "JUP" });
      expect(classifySearchIntent("USDC")).toEqual({ type: "ticker", ticker: "USDC" });
    });

    it("classifies trading pairs", () => {
      expect(classifySearchIntent("SOL/USDC")).toEqual({
        type: "pair",
        symbols: ["SOL", "USDC"],
      });
      expect(classifySearchIntent("USDT/USDC")).toEqual({
        type: "pair",
        symbols: ["USDT", "USDC"],
      });
      expect(classifySearchIntent("sol/usdc")).toEqual({
        type: "pair",
        symbols: ["SOL", "USDC"],
      });
    });

    it("classifies pool addresses", () => {
      const address = "13MEx6gjRadJNUdmToaGSzgeWHLH7FzScUQS9Mc5nYF5";
      expect(classifySearchIntent(address)).toEqual({ type: "address", address });
    });

    it("defaults to generic for unknown queries", () => {
      expect(classifySearchIntent("Jupiter")).toEqual({ type: "generic", text: "Jupiter" });
      expect(classifySearchIntent("some text")).toEqual({ type: "generic", text: "some text" });
    });

    it("handles empty query", () => {
      expect(classifySearchIntent("")).toEqual({ type: "generic", text: "" });
    });
  });

  describe("matchesIntent", () => {
    const sampleRow = {
      name: "SOL / USDC",
      dex: "orca",
      symbols: ["SOL", "USDC"],
    };

    it("matches generic substring search", () => {
      expect(matchesIntent(sampleRow, { type: "generic", text: "orca" })).toBe(true);
      expect(matchesIntent(sampleRow, { type: "generic", text: "USDC" })).toBe(true);
      expect(matchesIntent(sampleRow, { type: "generic", text: "USDT" })).toBe(false);
    });

    it("matches network intent (Solana)", () => {
      expect(matchesIntent(sampleRow, { type: "network", network: "solana" })).toBe(true);
      expect(matchesIntent(sampleRow, { type: "network", network: "ethereum" })).toBe(false);
    });

    it("matches ticker intent", () => {
      expect(matchesIntent(sampleRow, { type: "ticker", ticker: "SOL" })).toBe(true);
      expect(matchesIntent(sampleRow, { type: "ticker", ticker: "USDC" })).toBe(true);
      expect(matchesIntent(sampleRow, { type: "ticker", ticker: "JUP" })).toBe(false);
    });

    it("matches pair intent", () => {
      expect(
        matchesIntent(sampleRow, { type: "pair", symbols: ["SOL", "USDC"] }),
      ).toBe(true);
      expect(
        matchesIntent(sampleRow, { type: "pair", symbols: ["USDC", "SOL"] }),
      ).toBe(true);
      expect(
        matchesIntent(sampleRow, { type: "pair", symbols: ["SOL", "USDT"] }),
      ).toBe(false);
    });

    it("matches address intent", () => {
      const rowWithAddress = {
        name: "13MEx6gjRadJNUdmToaGSzgeWHLH7FzScUQS9Mc5nYF5",
        dex: "meteora",
        symbols: ["MU", "USDC"],
      };
      expect(
        matchesIntent(rowWithAddress, {
          type: "address",
          address: "13MEx6gjRadJNUdmToaGSzgeWHLH7FzScUQS9Mc5nYF5",
        }),
      ).toBe(true);
      expect(
        matchesIntent(rowWithAddress, {
          type: "address",
          address: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
        }),
      ).toBe(false);
    });
  });

  describe("common search scenarios", () => {
    it("Solana query returns Solana pools, not substring matches", () => {
      const solanaDexRow = {
        name: "USDT / USDC",
        dex: "pancakeswap-v3-solana",
        symbols: ["USDT", "USDC"],
      };
      const intent = classifySearchIntent("Solana");
      
      // Network intent should match
      expect(intent.type).toBe("network");
      // But it should still match because all committed pools are Solana
      expect(matchesIntent(solanaDexRow, intent)).toBe(true);
    });

    it("JUP ticker query finds Jupiter token", () => {
      const jupiterRow = {
        name: "JUP / USDC",
        dex: "raydium",
        symbols: ["JUP", "USDC"],
      };
      const intent = classifySearchIntent("JUP");
      
      expect(intent.type).toBe("ticker");
      expect(matchesIntent(jupiterRow, intent)).toBe(true);
    });

    it("SOL/USDC pair query finds exact pair", () => {
      const pairRow = {
        name: "SOL / USDC",
        dex: "orca",
        symbols: ["SOL", "USDC"],
      };
      const intent = classifySearchIntent("SOL/USDC");
      
      expect(intent.type).toBe("pair");
      expect(matchesIntent(pairRow, intent)).toBe(true);
    });
  });
});
