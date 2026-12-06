import { describe, expect, it } from "vitest";

import {
  basePriceUsd,
  tallySides,
  tradeSide,
} from "../../../../core/engine/tape/price-orientation.js";

/**
 * Which side of a trade a USD price belongs to.
 *
 * ## The measurement these tests pin
 *
 * `trades/range` returns two USD prices per row, and they belong to **different
 * tokens**. Measured live on Orca SOL/USDC for 2026-12-03:
 *
 * ```
 * kind  from  to    price_from_in_usd  price_to_in_usd
 * buy   USDC  SOL   1.00041            68.7426
 * sell  SOL   USDC  68.7426            1.00138
 * ```
 *
 * Reading `price_from_in_usd` on every row therefore mixed $1.00 and $70.00 into one
 * histogram: 50.54% of the recorded volume ended up below the day's candle low and
 * 0% could fall inside a band drawn around SOL's price. Base-normalising put 100%
 * of it inside the candle span.
 *
 * ## Why both orientations are asserted, not just the buggy one
 *
 * The fix is only correct if it works for **both** directions. A change that read
 * `price_to_in_usd` on every row would pass a single-direction test and reproduce
 * the same class of bug mirrored.
 */

const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const OTHER = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";

function addresses(from: string | null, to: string | null, base = SOL, quote = USDC) {
  return { fromTokenAddress: from, toTokenAddress: to, baseMint: base, quoteMint: quote };
}

describe("tradeSide", () => {
  it("reads a sell, where the traded-in token is the base", () => {
    // Measured row: kind "sell", from SOL to USDC, price_from 68.7426.
    expect(tradeSide(addresses(SOL, USDC))).toBe("base");
  });

  it("reads a buy, where the traded-in token is the quote", () => {
    // Measured row: kind "buy", from USDC to SOL, price_to 68.7426.
    expect(tradeSide(addresses(USDC, SOL))).toBe("quote");
  });

  it("resolves from the addresses even when `kind` would say the opposite", () => {
    // `kind` agreed with the addresses on 6,000 of 6,000 measured rows, but it is a
    // label about the trade while the addresses are the identity of the assets. Only
    // one of those can silently reverse a price, so the addresses decide.
    const asSell = { from_token_address: SOL, to_token_address: USDC, kind: "buy" };

    expect(tradeSide(addresses(asSell.from_token_address, asSell.to_token_address))).toBe("base");
  });

  it("is unresolved when neither address is the pool's pair", () => {
    expect(tradeSide(addresses(OTHER, OTHER))).toBe("unresolved");
  });

  it("is unresolved when both addresses match, which is not a pair at all", () => {
    // A pool whose base and quote mints are the same address is malformed, and a row
    // matching both would otherwise be priced from an arbitrary side.
    expect(tradeSide(addresses(SOL, USDC, SOL, SOL))).toBe("unresolved");
    expect(tradeSide(addresses(SOL, SOL, SOL, SOL))).toBe("unresolved");
  });

  it("is unresolved when a mint was never recorded", () => {
    // `data/tokens.json` is the only source of the pair. Without it there is nothing
    // to match against, and guessing would be the original bug.
    expect(tradeSide({ ...addresses(SOL, USDC), baseMint: null })).toBe("unresolved");
    expect(tradeSide({ ...addresses(SOL, USDC), quoteMint: null })).toBe("unresolved");
  });

  it("is unresolved when a row is missing an address", () => {
    expect(tradeSide(addresses(null, USDC))).toBe("unresolved");
    expect(tradeSide(addresses(SOL, null))).toBe("unresolved");
  });
});

describe("basePriceUsd", () => {
  it("takes price_from when the trade sold the base", () => {
    expect(basePriceUsd({ priceFromUsd: 68.7426, priceToUsd: 1.00138, side: "base" })).toBe(68.7426);
  });

  it("takes price_to when the trade bought the base", () => {
    // The same $68.7426, from the other field. Reading price_from here would return
    // the quote token's $1.00, which is the exact failure being fixed.
    expect(basePriceUsd({ priceFromUsd: 1.00041, priceToUsd: 68.7426, side: "quote" })).toBe(68.7426);
  });

  it("returns null for an unresolved side rather than picking a field", () => {
    expect(basePriceUsd({ priceFromUsd: 68.7426, priceToUsd: 1, side: "unresolved" })).toBeNull();
  });

  it("returns null for a missing, zero or negative price", () => {
    // A `0` would land in the first bucket and look like a real observation at the
    // bottom of the range, so it is refused here rather than filtered later.
    expect(basePriceUsd({ priceFromUsd: null, priceToUsd: 1, side: "base" })).toBeNull();
    expect(basePriceUsd({ priceFromUsd: 0, priceToUsd: 1, side: "base" })).toBeNull();
    expect(basePriceUsd({ priceFromUsd: -70, priceToUsd: 1, side: "base" })).toBeNull();
    expect(basePriceUsd({ priceFromUsd: 1, priceToUsd: Number.NaN, side: "quote" })).toBeNull();
    expect(basePriceUsd({ priceFromUsd: 1, priceToUsd: Infinity, side: "quote" })).toBeNull();
  });
});

describe("tallySides", () => {
  it("counts both sides so a recording can prove it exercised both", () => {
    // The measured PancakeSwap split: 1,204 sells of the base and 1,193 buys.
    const sides: ("base" | "quote")[] = [
      ...Array<"base">(1204).fill("base"),
      ...Array<"quote">(1193).fill("quote"),
    ];

    expect(tallySides(sides)).toEqual({ base: 1204, quote: 1193 });
  });

  it("reports a zero for a side with no trades rather than omitting it", () => {
    // A one-sided tally is the shape the orientation bug produced, and it has to be
    // visible in the file rather than silently absent.
    expect(tallySides(["base", "base"])).toEqual({ base: 2, quote: 0 });
    expect(tallySides([])).toEqual({ base: 0, quote: 0 });
  });
});
