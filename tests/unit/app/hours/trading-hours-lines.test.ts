import { describe, expect, it } from "vitest";

import { tradingHoursPanel } from "../../../../app/src/pages/hours/trading-hours-lines.js";
import type {
  HourBucket,
  TradingHoursProfile,
} from "../../../../core/types/trading-hours.js";

/**
 * The panel's data, and the one distinction that matters: a profile that could
 * not be built is a `missing` line, not an empty panel.
 *
 * ## Why the kind is on every line
 *
 * The renderer colours `missing` lines with the warning token. If the kind were
 * inferred from the text, a sentence beginning "Not measured:" would be the only
 * signal, and rewording a sentence would silently change the colour. The kind is
 * data so the style is not a string match.
 */

function bucket(hour: number, meanVolumeUsd: number, share: number): HourBucket {
  return { hour, volumeUsd: meanVolumeUsd, candles: 1, meanVolumeUsd, share };
}

function profile(): TradingHoursProfile {
  const peak = bucket(14, 8_309_855, 0.2);
  const quiet = bucket(10, 2_246_000, 0.05);
  return {
    buckets: [quiet, peak],
    totalVolumeUsd: 100_000_000,
    candleCount: 1000,
    topHours: [peak, bucket(15, 7_768_840, 0.06)],
    topShare: 0.26,
    hoursToHalf: 9,
    peak,
    quiet,
    ratio: 3.7,
  };
}

describe("tradingHoursPanel", () => {
  it("marks every line as a finding when a profile was measured", () => {
    const panel = tradingHoursPanel({ kind: "profile", profile: profile() });

    expect(panel.lines.length).toBeGreaterThan(0);
    expect(panel.lines.every((line) => line.kind === "finding")).toBe(true);
  });

  it("carries the profile through for the chart", () => {
    const measured = profile();
    const panel = tradingHoursPanel({ kind: "profile", profile: measured });

    expect(panel.profile).toBe(measured);
  });

  it("gives every line a stable, distinct key", () => {
    // The keys are React identity. A duplicate would make one line replace
    // another and the panel would silently lose a sentence.
    const panel = tradingHoursPanel({ kind: "profile", profile: profile() });
    const keys = panel.lines.map((line) => line.key);

    expect(new Set(keys).size).toBe(keys.length);
  });

  it("marks the line as missing when the profile could not be built", () => {
    const panel = tradingHoursPanel({ kind: "unavailable", reason: "too-few-candles" });

    expect(panel.lines).toHaveLength(1);
    expect(panel.lines[0]?.kind).toBe("missing");
    expect(panel.lines[0]?.text).toContain("Not measured:");
  });

  it("withholds the chart when there is no profile", () => {
    // A chart of an empty profile would draw 24 zero-height bars and look like a
    // measurement of nothing rather than an absence of one.
    const panel = tradingHoursPanel({ kind: "unavailable", reason: "no-hourly-series" });

    expect(panel.profile).toBeNull();
  });

  it("reports each unavailable reason as its own sentence", () => {
    const reasons = ["no-hourly-series", "too-few-candles", "no-volume", "too-few-hours"] as const;
    const texts = reasons.map(
      (reason) => tradingHoursPanel({ kind: "unavailable", reason }).lines[0]?.text,
    );

    expect(new Set(texts).size).toBe(4);
  });
});
