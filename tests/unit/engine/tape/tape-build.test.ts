import { describe, expect, it } from "vitest";

import { buildTape, describeExclusions } from "../../../../core/engine/tape/tape-build.js";
import type { RawTradeRow } from "../../../../core/engine/tape/tape-classify.js";

/**
 * The whole recording pipeline, on rows shaped like the API's.
 *
 * ## What this file is defending
 *
 * Three separate defects used to reach the committed tape at once, and each is
 * pinned by a test below:
 *
 *   1. **Orientation** — half the volume was the quote token's price, so 50.54% of
 *      it sat below the day's candle low. The fix is `price-orientation.ts`; the
 *      test that catches a regression is the one asserting a two-sided tally.
 *   2. **The day boundary** — rows stamped `date+1T00:00:00Z` were inside a tape
 *      labelled with `date`. $22,507 of another day's volume on Orca.
 *   3. **The anomaly count** — `include_anomalous` was never sent, so the zero was a
 *      fact about the request. The recorder now asks for them and excludes them
 *      itself, which is what makes the count evidence.
 */

const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const OTHER = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const DATE = "2026-12-03";
const PAIR = { baseMint: SOL, quoteMint: USDC, date: DATE, anchor: 68.7426 };

/** A sell of the base, as the API returned it. */
function sell(overrides: Partial<RawTradeRow> = {}): RawTradeRow {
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

/** A buy of the base, the other orientation, as the API returned it. */
function buy(overrides: Partial<RawTradeRow> = {}): RawTradeRow {
  return sell({
    kind: "buy",
    from_token_address: USDC,
    to_token_address: SOL,
    price_from_in_usd: 1.00041,
    price_to_in_usd: 68.7426,
    volume_in_usd: 201.27,
    ...overrides,
  });
}

describe("buildTape, both orientations", () => {
  it("prices both directions from the base token's side and tallies them", () => {
    // The regression test for the orientation bug: one sell and one buy, and both
    // must land at SOL's price rather than USDC's.
    const build = buildTape({ ...PAIR, trades: [sell(), buy()] });

    expect(build.used).toBe(2);
    expect(build.orientation).toEqual({ base: 1, quote: 1 });
    expect(build.buckets.minPrice).toBeCloseTo(68.7426, 6);
  });

  it("puts both directions in the same bucket, which the buggy recorder could not", () => {
    // Before the fix the two rows were $68.74 and $1.00, so they could never share a
    // bucket, and no band around SOL's price could contain the second.
    const build = buildTape({ ...PAIR, trades: [sell(), buy()] });

    expect(build.buckets.volumes).toHaveLength(1);
    expect(build.buckets.volume).toBeCloseTo(550.14 + 201.27, 6);
  });

  it("records the tally so a one-sided tape is visible in the file", () => {
    // A tape with `quote: 0` was built from one direction only — the shape the bug
    // produced — and a reader can see that without re-deriving anything.
    const build = buildTape({ ...PAIR, trades: [sell(), sell()] });

    expect(build.orientation).toEqual({ base: 2, quote: 0 });
  });
});

describe("buildTape, the day boundary", () => {
  it("drops a row stamped the first instant of the next day", () => {
    const build = buildTape({
      ...PAIR,
      trades: [sell(), sell({ block_timestamp: "2026-12-04T00:00:00Z", volume_in_usd: 22_507.64 })],
    });

    expect(build.used).toBe(1);
    expect(build.exclusions.offDay).toBe(1);
    // The next day's volume must not reach the histogram's total.
    expect(build.buckets.volume).toBeCloseTo(550.14, 6);
  });

  it("drops a row from the previous day", () => {
    // One priced row keeps the build from throwing, so the off-day count is what the
    // assertion is about rather than the refusal.
    const build = buildTape({
      ...PAIR,
      trades: [sell(), sell({ block_timestamp: "2026-12-02T23:59:59Z" })],
    });

    expect(build.used).toBe(1);
    expect(build.exclusions.offDay).toBe(1);
  });
});

describe("buildTape, the exclusions", () => {
  it("counts each reason separately rather than as one 'dropped' number", () => {
    // Five rows, four different fates. A single total would say the tape filtered
    // something without saying what, which is the state the old recorder was in.
    const build = buildTape({
      ...PAIR,
      trades: [
        sell(),
        sell({ is_anomalous: true }),
        sell({ from_token_address: OTHER, to_token_address: OTHER }),
        sell({ volume_in_usd: 0 }),
        sell({ block_timestamp: "2026-12-04T00:00:00Z" }),
      ],
    });

    expect(build.used).toBe(1);
    expect(build.exclusions).toEqual({ anomalous: 1, unresolved: 1, offDay: 1, unusable: 1 });
  });

  it("reports a refusal that names every count when no row could be priced", () => {
    // Writing a tape of zeros would let the audit report a measured $0.00 fee, which
    // is the one thing the product must never do.
    expect(() =>
      buildTape({
        ...PAIR,
        trades: [sell({ is_anomalous: true }), sell({ volume_in_usd: -1 })],
      }),
    ).toThrow(/anomalous 1.*unusable 1/s);
  });

  it("describes the exclusion counts in one sentence", () => {
    expect(describeExclusions({ anomalous: 1, unresolved: 2, offDay: 3, unusable: 4 })).toBe(
      "anomalous 1, off-day 3, unresolved 2, unusable 4",
    );
  });
});

describe("buildTape, the span", () => {
  it("spans only the priced trades, so it cannot claim coverage it excluded", () => {
    const build = buildTape({
      ...PAIR,
      trades: [
        sell({ block_timestamp: "2026-12-03T10:00:00Z" }),
        sell({ block_timestamp: "2026-12-03T02:00:00Z" }),
        sell({ block_timestamp: "2026-12-03T20:00:00Z", is_anomalous: true }),
      ],
    });

    expect(build.firstTs).toBe("2026-12-03T10:00:00Z");
    expect(build.lastTs).toBe("2026-12-03T02:00:00Z");
  });

  it("finds the newest and oldest regardless of the order rows arrived in", () => {
    // The endpoint returns newest first, but the span must not depend on that.
    const build = buildTape({
      ...PAIR,
      trades: [
        sell({ block_timestamp: "2026-12-03T05:00:00Z" }),
        sell({ block_timestamp: "2026-12-03T22:00:00Z" }),
        sell({ block_timestamp: "2026-12-03T11:00:00Z" }),
      ],
    });

    expect(build.firstTs).toBe("2026-12-03T22:00:00Z");
    expect(build.lastTs).toBe("2026-12-03T05:00:00Z");
  });
});

describe("buildTape, the pair", () => {
  it("refuses to record when the pool's mints were never looked up", () => {
    // Without the pair every row is unresolved, and a tape built by guessing the
    // orientation is the original bug. The refusal names the reason.
    expect(() =>
      buildTape({ ...PAIR, baseMint: null, quoteMint: null, trades: [sell(), buy()] }),
    ).toThrow(/unresolved 2/);
  });
});
