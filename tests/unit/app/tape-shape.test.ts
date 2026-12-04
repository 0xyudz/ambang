import { describe, it, expect } from "vitest";

import { isTape } from "../../../app/src/state/tape-shape.js";

/**
 * The check that decides whether a recorded tape reaches the audit at all.
 *
 * Two failures matter and they are opposites:
 *
 *   - too strict, and a real committed tape is refused, so the audit silently never
 *     runs on the data it was built for;
 *   - too loose, and a truncated file reaches `measuredFee` and throws while reading
 *     `histogram.bucketPrice`, turning a missing-data case into a blank page.
 *
 * The "loose" cases below are the important ones. Each removes exactly one field the
 * audit reads, so a check that only inspects `histogram.volumes` fails here.
 */

function tape(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    network: "solana",
    pool: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE",
    date: "2026-12-03",
    fetchedAt: "2026-12-04T00:00:00.000Z",
    complete: false,
    pages: 400,
    trades: 120_000,
    anomalous: 0,
    span: { firstTs: "2026-12-04T00:00:00Z", lastTs: "2026-12-03T10:49:40Z" },
    candle: { open: 70.449, high: 71.5, low: 68.1, close: 68.742, volumeUsd: 220_380_839 },
    histogram: { anchor: 70.449, minPrice: 68.1, bucketPrice: 0.0070449, volumes: [10, 20, 30] },
    ...overrides,
  };
}

function histogram(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { anchor: 70.449, minPrice: 68.1, bucketPrice: 0.0070449, volumes: [10, 20, 30], ...overrides };
}

function candle(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { open: 70.449, high: 71.5, low: 68.1, close: 68.742, volumeUsd: 220_380_839, ...overrides };
}

describe("isTape", () => {
  it("accepts a tape shaped like the committed recording", () => {
    expect(isTape(tape())).toBe(true);
  });

  it("refuses a value that is not an object", () => {
    expect(isTape(null)).toBe(false);
    expect(isTape([])).toBe(false);
    expect(isTape("tape")).toBe(false);
  });

  it("refuses a file missing any field the audit reads", () => {
    // Each of these would reach the audit and throw while reading a field the check
    // claimed to have verified.
    const missing: readonly string[] = [
      "schemaVersion",
      "network",
      "pool",
      "date",
      "fetchedAt",
      "complete",
      "pages",
      "trades",
      "anomalous",
      "span",
      "candle",
      "histogram",
    ];

    for (const field of missing) {
      const broken = tape();
      delete broken[field];
      expect(isTape(broken), `missing ${field}`).toBe(false);
    }
  });

  it("refuses a histogram with no volume array", () => {
    // An empty recording cannot support a measurement, and an absent array would
    // throw in `volumeInBand` before any bound comparison.
    expect(isTape(tape({ histogram: histogram({ volumes: [] }) }))).toBe(false);
    expect(isTape(tape({ histogram: histogram({ volumes: "none" }) }))).toBe(false);
  });

  it("refuses a zero-width bucket, which would make every band contain everything", () => {
    // With `bucketPrice === 0` every band would count every bucket and the audit
    // would report the whole day's volume as in range without a price comparison.
    expect(isTape(tape({ histogram: histogram({ bucketPrice: 0 }) }))).toBe(false);
  });

  it("refuses a non-positive anchor or minimum price", () => {
    expect(isTape(tape({ histogram: histogram({ anchor: 0 }) }))).toBe(false);
    expect(isTape(tape({ histogram: histogram({ minPrice: -1 }) }))).toBe(false);
  });

  it("refuses a volume that is not a finite non-negative number", () => {
    expect(isTape(tape({ histogram: histogram({ volumes: [10, -1] }) }))).toBe(false);
    expect(isTape(tape({ histogram: histogram({ volumes: [10, Number.NaN] }) }))).toBe(false);
  });

  it("refuses a candle the audit cannot price", () => {
    // `measuredFee` reads `candle.volumeUsd` for the coverage ratio and the estimate
    // reads the OHLC for the fraction in range.
    expect(isTape(tape({ candle: candle({ close: 0 }) }))).toBe(false);
    expect(isTape(tape({ candle: candle({ open: Number.NaN }) }))).toBe(false);
    expect(isTape(tape({ candle: candle({ volumeUsd: -1 }) }))).toBe(false);
  });

  it("accepts a zero candle volume, because a day with no trades is a real day", () => {
    // Unlike a price, a zero volume is a measurement rather than a missing value.
    expect(isTape(tape({ candle: candle({ volumeUsd: 0 }) }))).toBe(true);
  });

  it("accepts null span timestamps, which an empty prefix legitimately has", () => {
    expect(isTape(tape({ span: { firstTs: null, lastTs: null } }))).toBe(true);
  });

  it("refuses a count that is not a non-negative integer", () => {
    expect(isTape(tape({ pages: 400.5 }))).toBe(false);
    expect(isTape(tape({ trades: -1 }))).toBe(false);
    expect(isTape(tape({ anomalous: "0" }))).toBe(false);
  });

  it("refuses a completeness flag that is not a boolean", () => {
    // The flag decides whether every figure is hedged with "at least", so a string
    // here would silently turn a floor into a total.
    expect(isTape(tape({ complete: "false" }))).toBe(false);
  });

  it("refuses a schema version other than 1", () => {
    expect(isTape(tape({ schemaVersion: 2 }))).toBe(false);
  });
});
