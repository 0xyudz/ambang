import { describe, expect, it } from "vitest";

import { classifyTrade } from "../../../../core/engine/tape/tape-classify.js";
import type { RawTradeRow } from "../../../../core/engine/tape/tape-classify.js";

/**
 * One `trades/range` row, turned into a priced trade or a named exclusion.
 *
 * ## The regression this file exists for
 *
 * The old recorder read `price_from_in_usd` on every row. The rows below are the
 * shapes the API actually returned on Orca SOL/USDC for 2026-12-03, and they are
 * deliberately kept in both directions:
 *
 * ```
 * kind  from  to    price_from_in_usd  price_to_in_usd
 * sell  SOL   USDC  68.7426            1.00138
 * buy   USDC  SOL   1.00041            68.7426
 * ```
 *
 * A test with only the sell row would pass against the buggy code, because for a
 * sell the buggy field happens to be the right one. Both rows have to be present for
 * the test to be able to fail.
 */

const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const OTHER = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const DATE = "2026-12-03";
const PAIR = { baseMint: SOL, quoteMint: USDC, date: DATE };

/** A row shaped like the API's, with every field the classifier reads. */
function row(overrides: Partial<RawTradeRow> = {}): RawTradeRow {
  return {
    kind: "sell",
    from_token_address: SOL,
    to_token_address: USDC,
    price_from_in_usd: 68.7426,
    price_to_in_usd: 1.00138,
    volume_in_usd: 550.14,
    block_timestamp: "2026-12-03T12:00:00Z",
    is_anomalous: false,
    ...overrides,
  };
}

/** The same trade in the other direction, as the API returned it. */
function buyRow(overrides: Partial<RawTradeRow> = {}): RawTradeRow {
  return row({
    kind: "buy",
    from_token_address: USDC,
    to_token_address: SOL,
    price_from_in_usd: 1.00041,
    price_to_in_usd: 68.7426,
    volume_in_usd: 201.27,
    ...overrides,
  });
}

describe("classifyTrade, both orientations", () => {
  it("prices a sell of the base from price_from", () => {
    const outcome = classifyTrade(row(), PAIR);

    expect(outcome.kind).toBe("priced");
    if (outcome.kind !== "priced") return;
    expect(outcome.trade.price).toBe(68.7426);
    expect(outcome.side).toBe("base");
  });

  it("prices a buy of the base from price_to, not the quote's $1.00", () => {
    // The whole bug in one assertion: the base token's price is $68.7426, and the
    // field the old code read holds $1.00041.
    const outcome = classifyTrade(buyRow(), PAIR);

    expect(outcome.kind).toBe("priced");
    if (outcome.kind !== "priced") return;
    expect(outcome.trade.price).toBe(68.7426);
    expect(outcome.side).toBe("quote");
  });

  it("gives the same base price for the two directions of one trade", () => {
    // Both rows describe SOL at $68.7426. Before the fix they disagreed by a factor
    // of 70, which is what put half the volume below the candle's low.
    const sold = classifyTrade(row(), PAIR);
    const bought = classifyTrade(buyRow(), PAIR);
    if (sold.kind !== "priced" || bought.kind !== "priced") throw new Error("expected priced");

    expect(sold.trade.price / bought.trade.price).toBeCloseTo(1, 4);
  });

  it("carries the trade's own volume and timestamp through unchanged", () => {
    const outcome = classifyTrade(row({ volume_in_usd: "1234.56" }), PAIR);
    if (outcome.kind !== "priced") throw new Error("expected priced");

    expect(outcome.trade.volumeUsd).toBe(1234.56);
    expect(outcome.trade.timestamp).toBe("2026-12-03T12:00:00Z");
  });
});

describe("classifyTrade, the day filter", () => {
  it("excludes a row stamped the first instant of the next day", () => {
    // Measured: 21 such rows on page one of the Orca request, $22,507.64 in total.
    // The request cannot exclude them, because `to` is inclusive to the timestamp.
    const outcome = classifyTrade(row({ block_timestamp: "2026-12-04T00:00:00Z" }), PAIR);

    expect(outcome).toEqual({ kind: "excluded", reason: "offDay" });
  });

  it("keeps the last second of the day", () => {
    const outcome = classifyTrade(row({ block_timestamp: "2026-12-03T23:59:59Z" }), PAIR);

    expect(outcome.kind).toBe("priced");
  });

  it("excludes a row with no usable timestamp rather than assuming it belongs", () => {
    expect(classifyTrade(row({ block_timestamp: null }), PAIR)).toEqual({
      kind: "excluded",
      reason: "offDay",
    });
    expect(classifyTrade(row({ block_timestamp: "" }), PAIR)).toEqual({
      kind: "excluded",
      reason: "offDay",
    });
  });
});

describe("classifyTrade, the anomaly filter", () => {
  it("excludes a row the API flagged, and counts it separately from unusable ones", () => {
    // `is_anomalous` is the API's own judgement, so it is reported as its own reason
    // rather than folded into "unusable".
    expect(classifyTrade(row({ is_anomalous: true }), PAIR)).toEqual({
      kind: "excluded",
      reason: "anomalous",
    });
  });

  it("keeps a row that is explicitly not anomalous", () => {
    expect(classifyTrade(row({ is_anomalous: false }), PAIR).kind).toBe("priced");
  });

  it("does not treat a missing flag as an anomaly", () => {
    // A response that omits the field is not the API saying "unusable".
    const withoutFlag: RawTradeRow = {
      kind: "sell",
      from_token_address: SOL,
      to_token_address: USDC,
      price_from_in_usd: 68.7426,
      price_to_in_usd: 1.00138,
      volume_in_usd: 550.14,
      block_timestamp: "2026-12-03T12:00:00Z",
    };

    expect(classifyTrade(withoutFlag, PAIR).kind).toBe("priced");
  });

  it("checks the anomaly before the day, so a flagged row is never priced", () => {
    // Order matters: an anomalous row outside the day would otherwise be counted as
    // an off-day row, and the anomaly count would understate the filtering.
    const both = row({ is_anomalous: true, block_timestamp: "2026-12-04T00:00:00Z" });

    expect(classifyTrade(both, PAIR)).toEqual({ kind: "excluded", reason: "anomalous" });
  });
});

describe("classifyTrade, unusable rows", () => {
  it("excludes a row whose addresses are not this pool's pair", () => {
    const other = row({ from_token_address: OTHER, to_token_address: OTHER });

    expect(classifyTrade(other, PAIR)).toEqual({ kind: "excluded", reason: "unresolved" });
  });

  it("excludes a row with a missing or non-positive price", () => {
    // `Number(null)` is 0, so an absent price would otherwise look like a real
    // observation at the bottom of the range.
    for (const bad of [null, "", "abc", 0, -70, Number.NaN]) {
      const outcome = classifyTrade(row({ price_from_in_usd: bad }), PAIR);
      expect(outcome, String(bad)).toEqual({ kind: "excluded", reason: "unusable" });
    }
  });

  it("excludes a row with a missing or non-positive volume", () => {
    // `Number("")` is 0, so a blank volume is a missing value rather than a measured
    // zero, and counting the row as used would inflate the tape's trade count.
    for (const bad of [null, "", 0, -1, Number.NaN]) {
      const outcome = classifyTrade(row({ volume_in_usd: bad }), PAIR);
      expect(outcome, String(bad)).toEqual({ kind: "excluded", reason: "unusable" });
    }
  });

  it("accepts a numeric string, which is how the API sends amounts", () => {
    const outcome = classifyTrade(
      row({ price_from_in_usd: "68.7426", volume_in_usd: "550.14" }),
      PAIR,
    );
    if (outcome.kind !== "priced") throw new Error("expected priced");

    expect(outcome.trade.price).toBe(68.7426);
    expect(outcome.trade.volumeUsd).toBe(550.14);
  });

  it("reads the price from the field the side names, even when the other field is broken", () => {
    // A sell's price comes from `price_from`; a broken `price_to` must not disqualify
    // a row whose base price is perfectly readable.
    const outcome = classifyTrade(row({ price_to_in_usd: "garbage" }), PAIR);

    expect(outcome.kind).toBe("priced");
  });
});
