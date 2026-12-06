import { describe, expect, it } from "vitest";

import { feeGap } from "../../../../core/engine/fees/fee-gap.js";
import type { TapeMeasurement } from "../../../../core/types/fee-audit.js";

/**
 * The comparison between the model's fee and the tape's.
 *
 * ## Why `ratio: null` is a first-class state
 *
 * The most important case this module exists for is `estimated === 0` with
 * `measured > 0`: the model said the range earned nothing and the tape says it
 * earned something. That is not a ratio of infinity, it is a category difference,
 * and the copy branches on `null` to say "the model charged nothing" rather than
 * printing a nonsense factor. Measured on Orca at ±1%, this is exactly what
 * happened: $0.00 estimated against $0.39 measured.
 */

function measured(overrides: Partial<TapeMeasurement> = {}): TapeMeasurement {
  return {
    volumeInBandUsd: 1000,
    volumeInBandShare: 0.5,
    feeUsd: 2.5,
    coverage: {
      cause: "measurement-residue",
      ratio: 1,
      clamped: 1,
      exceededOne: false,
      excessFraction: 0,
      tapeVolumeUsd: 2000,
      candleVolumeUsd: 2000,
    },
    complete: true,
    ...overrides,
  };
}

describe("feeGap", () => {
  it("reports the gap and the ratio when the model charged something", () => {
    const gap = feeGap({ estimatedUsd: 10, measured: measured({ feeUsd: 2.5 }) });

    expect(gap.gapUsd).toBeCloseTo(-7.5, 12);
    expect(gap.ratio).toBeCloseTo(0.25, 12);
  });

  it("returns a null ratio when the model charged nothing", () => {
    // The measured Orca ±1% case: the close finished outside the band.
    const gap = feeGap({ estimatedUsd: 0, measured: measured({ feeUsd: 0.39 }) });

    expect(gap.ratio).toBeNull();
    expect(gap.gapUsd).toBeCloseTo(0.39, 12);
  });

  it("still reports a ratio of zero when the tape measured nothing in the band", () => {
    // A zero measurement is a real result, unlike an absent one, so it is a ratio.
    const gap = feeGap({ estimatedUsd: 10, measured: measured({ feeUsd: 0 }) });

    expect(gap.ratio).toBe(0);
    expect(gap.gapUsd).toBe(-10);
  });

  it("carries the tape's completeness so the copy knows whether to say 'at least'", () => {
    const gap = feeGap({ estimatedUsd: 10, measured: measured({ complete: false }) });

    expect(gap.complete).toBe(false);
  });

  it("refuses a negative estimate, which would be a cost mistaken for a fee", () => {
    expect(() => feeGap({ estimatedUsd: -1, measured: measured() })).toThrow(RangeError);
    expect(() => feeGap({ estimatedUsd: Number.NaN, measured: measured() })).toThrow(RangeError);
  });

  it("treats an estimate of exactly zero as a valid input, not a division error", () => {
    expect(() => feeGap({ estimatedUsd: 0, measured: measured() })).not.toThrow();
  });
});
