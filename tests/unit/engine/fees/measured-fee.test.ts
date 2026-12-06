import { describe, expect, it } from "vitest";

import { measuredFee, volumeInBand } from "../../../../core/engine/fees/measured-fee.js";
import type { Tape } from "../../../../core/types/tape.js";

/**
 * The fee a band actually earned, measured from a recorded tape.
 *
 * ## The claim these tests pin
 *
 * The daily model charges `fractionInRange` from the day's **close**, so a day whose
 * close finished outside the band contributes exactly nothing however much volume
 * traded inside it. The tape is the counter-evidence, and these tests fix the two
 * properties that make it usable:
 *
 *   1. Only buckets **wholly inside** the band are counted. A straddling bucket is
 *      not split, because splitting it would invent a price distribution inside the
 *      bucket that the recording does not contain.
 *   2. A band with no evidence returns `null`, never `0`. Zero is a measurement and
 *      absence is not.
 *
 * ## Why the fixtures are shaped like the real file
 *
 * `data/tapes/` holds a real recording, and the shape here matches it field for
 * field so a change to the type breaks these tests rather than only the recording
 * script.
 */

/** A tape whose buckets are one dollar wide, starting at `minPrice`. */
function tape(volumes: readonly number[], overrides: Partial<Tape> = {}): Tape {
  return {
    schemaVersion: 2,
    network: "solana",
    pool: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE",
    date: "2026-12-03",
    fetchedAt: "2026-12-04T00:00:00.000Z",
    complete: true,
    pages: 1,
    trades: 10,
    exclusions: { anomalous: 0, unresolved: 0, offDay: 0, unusable: 0 },
    orientation: { base: 6, quote: 4 },
    span: { firstTs: "2026-12-03T00:00:00Z", lastTs: "2026-12-03T23:59:59Z" },
    candle: { open: 100, high: 110, low: 90, close: 105, volumeUsd: 1000 },
    histogram: { anchor: 100, minPrice: 98, bucketPrice: 1, volumes },
    ...overrides,
  };
}

const SHARE = 0.01;
const TIER = 0.0025;

describe("volumeInBand", () => {
  it("counts only buckets wholly inside the band", () => {
    // Buckets: [98,99) [99,100) [100,101) [101,102) [102,103)
    const recorded = tape([10, 20, 30, 40, 50]);

    // Band [99, 102] contains [99,100) [100,101) [101,102) exactly.
    expect(volumeInBand(recorded, 99, 102)).toBe(90);
  });

  it("excludes a bucket that straddles a bound rather than splitting it", () => {
    // The band starts mid-bucket at 99.5, so [99,100) is only half inside. Splitting
    // it would halve the volume and invent a distribution the tape does not have.
    const recorded = tape([10, 20, 30, 40, 50]);

    expect(volumeInBand(recorded, 99.5, 102)).toBe(70);
  });

  it("returns zero when the band sits between buckets", () => {
    // Not a claim that nothing traded: it is a claim that no bucket is inside. The
    // caller turns this into `no-volume-in-band` rather than a measured zero.
    const recorded = tape([10, 20, 30, 40, 50]);

    expect(volumeInBand(recorded, 90, 91)).toBe(0);
  });

  it("refuses inverted or non-positive bounds", () => {
    const recorded = tape([10, 20, 30]);

    expect(() => volumeInBand(recorded, 102, 99)).toThrow(RangeError);
    expect(() => volumeInBand(recorded, 0, 99)).toThrow(RangeError);
    expect(() => volumeInBand(recorded, Number.NaN, 99)).toThrow(RangeError);
  });
});

describe("measuredFee", () => {
  it("prices the in-band volume at the tier and the position's share", () => {
    // 90 inside a band out of 150 recorded, at 0.25% and a 1% share.
    const recorded = tape([10, 20, 30, 40, 50]);

    const result = measuredFee({ tape: recorded, lower: 99, upper: 102, share: SHARE, feeTier: TIER });

    expect(result).not.toBeNull();
    expect(result!.volumeInBandUsd).toBe(90);
    expect(result!.feeUsd).toBeCloseTo(90 * TIER * SHARE, 12);
  });

  it("reports the in-band share of the recorded volume", () => {
    const recorded = tape([10, 20, 30, 40, 50]);

    const result = measuredFee({ tape: recorded, lower: 99, upper: 102, share: SHARE, feeTier: TIER });

    expect(result!.volumeInBandShare).toBeCloseTo(90 / 150, 12);
  });

  it("reports coverage against the candle's own volume, with the cause named", () => {
    // The tape saw 150 of the candle's 1000, so a reader knows the figure is a floor.
    const recorded = tape([10, 20, 30, 40, 50]);

    const result = measuredFee({ tape: recorded, lower: 99, upper: 102, share: SHARE, feeTier: TIER });

    expect(result!.coverage.ratio).toBeCloseTo(0.15, 12);
    expect(result!.coverage.candleVolumeUsd).toBe(1000);
    expect(result!.coverage.cause).toBe("measurement-residue");
  });

  it("names a shortfall against an incomplete tape as a prefix, not a measurement", () => {
    // `complete: false` is the tape's own statement that it stopped at the page
    // quota, so its ratio is a lower bound and the copy has to say "floor".
    const partial = tape([10, 20, 30, 40, 50], { complete: false });

    const result = measuredFee({ tape: partial, lower: 99, upper: 102, share: SHARE, feeTier: TIER });

    expect(result!.coverage.cause).toBe("prefix");
  });

  it("reports a tape volume above the candle's as an excess rather than clamping silently", () => {
    // Measured on the complete PancakeSwap tape: $1,006,864.28 against $1,006,495.14.
    const over = tape([600, 600], { candle: { open: 100, high: 110, low: 90, close: 105, volumeUsd: 1000 } });

    const result = measuredFee({ tape: over, lower: 98, upper: 101, share: SHARE, feeTier: TIER });

    expect(result!.coverage.ratio).toBeCloseTo(1.2, 12);
    expect(result!.coverage.clamped).toBe(1);
    expect(result!.coverage.exceededOne).toBe(true);
    expect(result!.coverage.excessFraction).toBeCloseTo(0.2, 12);
  });

  it("carries the tape's completeness through, so the copy can say 'at least'", () => {
    const partial = tape([10, 20, 30, 40, 50], { complete: false });

    const result = measuredFee({ tape: partial, lower: 99, upper: 102, share: SHARE, feeTier: TIER });

    expect(result!.complete).toBe(false);
  });

  it("returns null rather than zero when the tape has no volume at all", () => {
    // An empty recording is absence of evidence, not a measured zero fee.
    const empty = tape([0, 0, 0]);

    expect(measuredFee({ tape: empty, lower: 99, upper: 102, share: SHARE, feeTier: TIER })).toBeNull();
  });

  it("does not apply fractionInRange, because the tape already measured it", () => {
    // The band's in-band volume IS the in-range volume. Multiplying by a fraction
    // again would count the range restriction twice.
    const recorded = tape([10, 20, 30, 40, 50]);

    const result = measuredFee({ tape: recorded, lower: 99, upper: 102, share: SHARE, feeTier: TIER });

    expect(result!.feeUsd).toBeCloseTo(result!.volumeInBandUsd * TIER * SHARE, 12);
  });

  it("refuses a share outside (0, 1] and a tier outside [0, 1)", () => {
    const recorded = tape([10, 20, 30]);

    expect(() =>
      measuredFee({ tape: recorded, lower: 99, upper: 102, share: 0, feeTier: TIER }),
    ).toThrow(RangeError);
    expect(() =>
      measuredFee({ tape: recorded, lower: 99, upper: 102, share: 1.5, feeTier: TIER }),
    ).toThrow(RangeError);
    expect(() =>
      measuredFee({ tape: recorded, lower: 99, upper: 102, share: SHARE, feeTier: 1 }),
    ).toThrow(RangeError);
  });
});
