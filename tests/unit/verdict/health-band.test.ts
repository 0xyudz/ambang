import { describe, it, expect } from "vitest";

import { HEALTH_BAND_VERDICT, HEALTH_BAND_WORD } from "../../../core/verdict/health-band.js";
import type { HealthBand } from "../../../core/engine/score/position-health.js";

/**
 * The words are the product claim, so they are pinned exactly.
 *
 * The subject is the range. A verdict that said "Buy", "Watch" or "Avoid" would
 * be the reskin this product exists not to be, and the failure would not be
 * visible in any numeric test.
 */

const BANDS: readonly HealthBand[] = ["safe", "borderline", "out", "incomplete"];

describe("every band has both a word and a verdict", () => {
  it("covers all four bands in each vocabulary", () => {
    expect(Object.keys(HEALTH_BAND_WORD).sort()).toEqual([...BANDS].sort());
    expect(Object.keys(HEALTH_BAND_VERDICT).sort()).toEqual([...BANDS].sort());
  });

  it("never uses a market verdict", () => {
    const banned = /^(buy|sell|watch|avoid|hold|bullish|bearish)$/i;
    for (const band of BANDS) {
      expect(HEALTH_BAND_WORD[band]).not.toMatch(banned);
      expect(HEALTH_BAND_VERDICT[band]).not.toMatch(banned);
    }
  });

  it("says Not enough data for an incomplete score, not a bad result", () => {
    // The most dangerous substitution in the product: a missing component is not
    // a failing position. "Out of range" here would be a claim never measured.
    expect(HEALTH_BAND_VERDICT.incomplete).toBe("Not enough data");
    expect(HEALTH_BAND_WORD.incomplete).toBe("incomplete");
  });

  it("keeps the threshold metaphor in every verdict", () => {
    expect(HEALTH_BAND_VERDICT.safe).toBe("In range");
    expect(HEALTH_BAND_VERDICT.borderline).toBe("At the threshold");
    expect(HEALTH_BAND_VERDICT.out).toBe("Far from the threshold");
  });

  it("gives each band a distinct verdict, so two bands cannot read the same", () => {
    expect(new Set(BANDS.map((band) => HEALTH_BAND_VERDICT[band])).size).toBe(BANDS.length);
  });

  it("keeps the band word lowercase, because it sits inside a sentence", () => {
    for (const band of BANDS) {
      expect(HEALTH_BAND_WORD[band]).toBe(HEALTH_BAND_WORD[band].toLowerCase());
    }
  });
});
