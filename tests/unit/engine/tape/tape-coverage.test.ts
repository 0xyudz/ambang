import { describe, expect, it } from "vitest";

import { tapeCoverage } from "../../../../core/engine/tape/tape-coverage.js";

/**
 * How much of a day's candle volume the tape actually saw.
 *
 * ## The two measured tapes these tests are built from
 *
 * ```
 * Orca     tape $152,881,473.73  candle $220,380,838.98  ratio 0.6937  complete=false
 * Pancake  tape $1,006,864.28    candle $1,006,495.14    ratio 1.000367 complete=true
 * ```
 *
 * The Pancake tape is the interesting one: it is complete, it contains zero off-day
 * rows, and its volume is **larger** than the day's candle volume by $369.13. That
 * excess is not a boundary bug and not a recording bug — the tape sums per-trade
 * `volume_in_usd` while the candle comes from the OHLCV aggregator, and two
 * pipelines measuring one day disagree slightly.
 *
 * ## Why the module reports the excess instead of clamping it
 *
 * "100.04% of a day" is not a quantity that can exist, so something has to give.
 * Clamping alone would hide both the $369.13 and which of the causes produced it.
 * The reading therefore carries the raw ratio, the clamped value, the excess, and a
 * named cause, and the copy decides what to say.
 */

describe("tapeCoverage", () => {
  it("measures a prefix against the candle and names it a prefix", () => {
    const coverage = tapeCoverage({
      tapeVolumeUsd: 152_855_368.36,
      candleVolumeUsd: 220_380_838.98,
      complete: false,
    });

    expect(coverage.cause).toBe("prefix");
    expect(coverage.ratio).toBeCloseTo(0.6936, 4);
    expect(coverage.clamped).toBeCloseTo(0.6936, 4);
    expect(coverage.exceededOne).toBe(false);
    expect(coverage.excessFraction).toBe(0);
  });

  it("reports the measured excess on a complete tape rather than clamping it away", () => {
    // $1,006,864.28 against $1,006,495.14: the real PancakeSwap figures.
    const coverage = tapeCoverage({
      tapeVolumeUsd: 1_006_864.28,
      candleVolumeUsd: 1_006_495.14,
      complete: true,
    });

    expect(coverage.cause).toBe("measurement-residue");
    expect(coverage.ratio).toBeCloseTo(1.000367, 6);
    expect(coverage.clamped).toBe(1);
    expect(coverage.exceededOne).toBe(true);
    expect(coverage.excessFraction).toBeCloseTo(0.000367, 6);
  });

  it("carries both volumes, so the copy can print the difference", () => {
    const coverage = tapeCoverage({
      tapeVolumeUsd: 1_006_864.28,
      candleVolumeUsd: 1_006_495.14,
      complete: true,
    });

    expect(coverage.tapeVolumeUsd - coverage.candleVolumeUsd).toBeCloseTo(369.14, 2);
  });

  it("names a complete tape under 100% a measurement rather than a prefix", () => {
    // The distinction matters: a complete tape under the candle's volume is still a
    // measurement, so the copy must not say "floor".
    const coverage = tapeCoverage({
      tapeVolumeUsd: 990,
      candleVolumeUsd: 1000,
      complete: true,
    });

    expect(coverage.cause).toBe("measurement-residue");
    expect(coverage.ratio).toBeCloseTo(0.99, 12);
    expect(coverage.exceededOne).toBe(false);
  });

  it("treats a zero tape volume as a measurement of zero, not as missing data", () => {
    // Nothing usable was recorded, and that is a fact about the tape. Only the
    // denominator being absent makes the ratio undefined.
    const coverage = tapeCoverage({ tapeVolumeUsd: 0, candleVolumeUsd: 1000, complete: true });

    expect(coverage.ratio).toBe(0);
    expect(coverage.clamped).toBe(0);
    expect(coverage.cause).toBe("measurement-residue");
  });

  it("returns no ratio at all when the candle has no volume", () => {
    // `tapeCoverage` must not divide by zero, and it must not report `0%` either:
    // there is no denominator, so there is no share of the day to state.
    const coverage = tapeCoverage({ tapeVolumeUsd: 500, candleVolumeUsd: 0, complete: true });

    expect(coverage.cause).toBe("no-candle-volume");
    expect(coverage.ratio).toBeNull();
    expect(coverage.clamped).toBeNull();
    expect(coverage.exceededOne).toBe(false);
    expect(coverage.excessFraction).toBe(0);
  });

  it("narrows the ratio to a number in the measured cases", () => {
    // The union exists so a caller cannot reach `formatPct` with a null. This pins
    // the discriminant that makes the narrowing work.
    const measured = tapeCoverage({ tapeVolumeUsd: 500, candleVolumeUsd: 1000, complete: true });
    expect(measured.cause).not.toBe("no-candle-volume");
    if (measured.cause === "no-candle-volume") return;

    expect(Number.isFinite(measured.ratio)).toBe(true);
  });

  it("refuses a negative or non-finite volume rather than producing a nonsense ratio", () => {
    // A negative volume is not a measurement, and it would make the ratio negative.
    expect(() => tapeCoverage({ tapeVolumeUsd: -1, candleVolumeUsd: 1000, complete: true })).toThrow(
      RangeError,
    );
    expect(() =>
      tapeCoverage({ tapeVolumeUsd: 1, candleVolumeUsd: Number.NaN, complete: true }),
    ).toThrow(RangeError);
    expect(() =>
      tapeCoverage({ tapeVolumeUsd: Number.POSITIVE_INFINITY, candleVolumeUsd: 1, complete: true }),
    ).toThrow(RangeError);
  });
});
