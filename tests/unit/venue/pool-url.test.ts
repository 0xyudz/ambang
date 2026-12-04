import { describe, expect, it } from "vitest";

import { poolPageUrl, rangePrefill } from "../../../core/venue/pool-url.js";

/**
 * The venue deep link.
 *
 * ## What this file is protecting
 *
 * A URL in this table is a claim that a specific page exists. Each one was loaded
 * in a real browser on 2026-12-04 and checked twice — that a real pool renders its
 * own name and TVL, and that a malformed address does not. If somebody adds a
 * fourth venue without doing that, these tests still pass, so the table's own
 * comment is the guard. What these tests *can* pin is the shape of the answer:
 * which venues are offered, which are refused, and that a refusal never silently
 * becomes a guess.
 *
 * ## Why `pancakeswap-v3-solana` is asserted absent
 *
 * The product tracks one such pool, so its absence from the table is a real
 * refusal a reader will meet on the card. Pinning it here means adding a link for
 * it becomes a deliberate edit with a measurement behind it, not an accident.
 */

const ORCA_POOL = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
const RAYDIUM_POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const METEORA_POOL = "13MEx6gjRadJNUdmToaGSzgeWHLH7FzScUQS9Mc5nYF5";

describe("poolPageUrl", () => {
  it("links an Orca pool to its page on orca.so", () => {
    // Verified 2026-12-04: the page rendered "SOL / USDC" and $17.4 M TVL.
    expect(poolPageUrl({ dex: "orca", address: ORCA_POOL })).toEqual({
      kind: "link",
      url: `https://www.orca.so/pools/${ORCA_POOL}`,
    });
  });

  it("links a Raydium CLMM pool to the create-position page", () => {
    // Verified 2026-12-04: the page rendered "SOL / USDC" and $5.3 M liquidity.
    expect(poolPageUrl({ dex: "raydium-clmm", address: RAYDIUM_POOL })).toEqual({
      kind: "link",
      url: `https://raydium.io/clmm/create-position/?pool_id=${RAYDIUM_POOL}`,
    });
  });

  it("links a Meteora pool to its DLMM page", () => {
    // Verified 2026-12-04: the page rendered "MU - USDC" and $2.80 M TVL. This is
    // the venue two of the three tokenized-stock pools sit on.
    expect(poolPageUrl({ dex: "meteora", address: METEORA_POOL })).toEqual({
      kind: "link",
      url: `https://app.meteora.ag/dlmm/${METEORA_POOL}`,
    });
  });

  it("refuses a venue with no verified page", () => {
    // PancakeSwap is tracked but its link was never verified, so the honest answer
    // is a refusal rather than a guessed URL.
    expect(poolPageUrl({ dex: "pancakeswap-v3-solana", address: RAYDIUM_POOL })).toEqual({
      kind: "unavailable",
      reason: "unverified-venue",
    });
  });

  it("refuses a pool whose venue is unknown", () => {
    // `dex` is `string | null`; a null is "the API did not say", which is not a
    // licence to pick a default.
    expect(poolPageUrl({ dex: null, address: ORCA_POOL })).toEqual({
      kind: "unavailable",
      reason: "no-dex",
    });
  });

  it("refuses an address that is not base58", () => {
    // The address becomes a path segment. A malformed one would produce a link to
    // an error page the reader would blame on Ambang.
    expect(poolPageUrl({ dex: "orca", address: "not-an-address" })).toEqual({
      kind: "unavailable",
      reason: "bad-address",
    });
  });

  it("refuses an address with a path separator in it", () => {
    // The specific attack the pattern exists to stop: an address is not trusted
    // just because it came out of a committed file.
    expect(poolPageUrl({ dex: "orca", address: "../../etc/passwd" })).toEqual({
      kind: "unavailable",
      reason: "bad-address",
    });
  });

  it("never returns a URL for a refusal", () => {
    // The outcome is a discriminated union, so a caller cannot read a `url` off a
    // refusal without a type error. This asserts the runtime side of that.
    const refusals = [
      poolPageUrl({ dex: null, address: ORCA_POOL }),
      poolPageUrl({ dex: "pancakeswap-v3-solana", address: ORCA_POOL }),
      poolPageUrl({ dex: "orca", address: "x" }),
    ];

    for (const refusal of refusals) {
      expect(refusal.kind).toBe("unavailable");
      expect("url" in refusal).toBe(false);
    }
  });
});

describe("rangePrefill", () => {
  it("formats both bounds with the card's own formatter", () => {
    // The panel must not build price strings of its own: a venue reading two
    // decimals and a panel reading four would show two ranges for one position.
    const prefill = rangePrefill({ lower: 65.139, upper: 79.462 }, (value) => value.toFixed(2));

    expect(prefill).toEqual({ lower: "65.14", upper: "79.46" });
  });

  it("uses whatever formatter it is given, so the caller owns the digits", () => {
    const prefill = rangePrefill({ lower: 0.0001, upper: 0.0002 }, (value) => value.toFixed(4));

    expect(prefill.lower).toBe("0.0001");
    expect(prefill.upper).toBe("0.0002");
  });
});
