import { describe, expect, it } from "vitest";

import {
  HOURS_DISCLOSURE,
  concentrationLine,
  hourLabel,
  hoursCaveatLine,
  hoursUnavailableLine,
  sampleLine,
  shareLabel,
  spreadLine,
  tradingHoursLines,
} from "../../../core/format/trading-hours-copy.js";
import type {
  HourBucket,
  TradingHoursProfile,
} from "../../../core/types/trading-hours.js";

/**
 * The trading-hours panel's sentences.
 *
 * ## What is actually being tested
 *
 * Not spelling. Three claims have to hold or the panel misleads:
 *
 *   1. The share comes before the hours, so a reader who stops early has the
 *      number that matters.
 *   2. An infinite ratio is described in words, never printed as `Infinityx`.
 *   3. The caveat says the estimate is *qualified*, not corrected -- the panel
 *      has no correction to offer.
 *
 * The fourth claim, that concentration is not a stock signal, lives in the
 * disclosure constant and is tested for the sentence that states the refutation.
 */

function bucket(hour: number, meanVolumeUsd: number, share: number): HourBucket {
  return {
    hour,
    volumeUsd: meanVolumeUsd * 10,
    candles: 10,
    meanVolumeUsd,
    share,
  };
}

function profile(overrides: Partial<TradingHoursProfile> = {}): TradingHoursProfile {
  const peak = bucket(14, 8_309_855, 0.2);
  const quiet = bucket(10, 2_246_000, 0.05);
  return {
    buckets: [quiet, peak],
    totalVolumeUsd: 100_000_000,
    candleCount: 1000,
    topHours: [peak, bucket(15, 7_768_840, 0.06), bucket(13, 5_553_202, 0.02), bucket(16, 5_118_436, 0.01)],
    topShare: 0.2979,
    hoursToHalf: 9,
    peak,
    quiet,
    ratio: 3.6996,
    ...overrides,
  };
}

describe("concentrationLine", () => {
  it("leads with the share and then names the hours", () => {
    const line = concentrationLine(profile());

    expect(line).toContain("29.8%");
    expect(line.indexOf("29.8%")).toBeLessThan(line.indexOf("14:00"));
  });

  it("formats each hour as a span, not a point", () => {
    // "14:00 UTC" would be ambiguous about whether it means the hour starting at
    // 14:00 or ending at it. The span states both edges.
    expect(concentrationLine(profile())).toContain("14:00–15:00 UTC");
  });

  it("pads the label into the shared column", () => {
    // The line is rendered in a monospace font with `pre-wrap`, so the alignment
    // travels inside the string.
    expect(concentrationLine(profile()).startsWith("Hours     ")).toBe(true);
  });
});

describe("spreadLine", () => {
  it("states the factor and both volumes", () => {
    const line = spreadLine(profile());

    expect(line).toContain("3.70x");
    expect(line).toContain("14:00–15:00 UTC");
    expect(line).toContain("10:00–11:00 UTC");
    expect(line).toContain("$8.3 M");
    expect(line).toContain("$2.2 M");
  });

  it("describes an infinite ratio in words", () => {
    // `formatRatio` refuses a non-finite input, so printing the ratio directly
    // would throw. The sentence has to change shape instead.
    const line = spreadLine(
      profile({
        ratio: Number.POSITIVE_INFINITY,
        quiet: bucket(7, 0, 0),
      }),
    );

    expect(line).toContain("traded nothing at all");
    expect(line).not.toContain("Infinity");
  });
});

describe("hoursCaveatLine", () => {
  it("says the estimate is qualified, not corrected", () => {
    // The panel has no correction to offer. A sentence that implied one would be
    // the panel claiming a result it does not compute.
    const line = hoursCaveatLine(profile());

    expect(line).toContain("qualifies the estimate");
    expect(line).toContain("does not correct it");
  });

  it("names the hour count that reaches half the volume", () => {
    expect(hoursCaveatLine(profile({ hoursToHalf: 9 }))).toContain("in 9 hours");
  });

  it("says 'a single hour' when one hour reaches half", () => {
    // "in 1 hours" would be the kind of detail that makes a panel look unread.
    expect(hoursCaveatLine(profile({ hoursToHalf: 1 }))).toContain("in a single hour");
  });
});

describe("sampleLine", () => {
  it("states the candle count and the hour count", () => {
    const line = sampleLine(profile());

    expect(line).toContain("1000 hourly candles");
    expect(line).toContain("2 UTC hours");
  });

  it("says hours are ranked per candle, so the weight is visible", () => {
    expect(sampleLine(profile())).toContain("volume per candle");
  });
});

describe("hoursUnavailableLine", () => {
  it("has a distinct sentence for each reason", () => {
    const sentences = [
      hoursUnavailableLine("no-hourly-series"),
      hoursUnavailableLine("too-few-candles"),
      hoursUnavailableLine("no-volume"),
      hoursUnavailableLine("too-few-hours"),
    ];

    expect(new Set(sentences).size).toBe(4);
    for (const sentence of sentences) expect(sentence).toContain("Not measured:");
  });

  it("explains that daily candles say nothing about hours", () => {
    // The ordinary case. Without this clause the reason reads like a bug.
    expect(hoursUnavailableLine("no-hourly-series")).toContain("Daily candles say nothing");
  });
});

describe("tradingHoursLines", () => {
  it("returns the four lines in reading order", () => {
    const lines = tradingHoursLines({ kind: "profile", profile: profile() });

    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain("29.8%");
    expect(lines[1]).toContain("Spread");
    expect(lines[2]).toContain("Caveat");
    expect(lines[3]).toContain("Sample");
  });

  it("returns one line when the profile could not be built", () => {
    const lines = tradingHoursLines({ kind: "unavailable", reason: "no-volume" });

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("Not measured:");
  });
});

describe("HOURS_DISCLOSURE", () => {
  it("states the refutation before the reader can form the wrong inference", () => {
    // The panel's number invites "so this is a stock". The measurement refuses it,
    // so the disclosure has to say so rather than leaving the reader to conclude.
    expect(HOURS_DISCLOSURE).toContain("not of what it holds");
    expect(HOURS_DISCLOSURE).toContain("stablecoin");
  });

  it("says it changes no figure on the card", () => {
    // Otherwise the panel reads as a correction to the fee, which it is not.
    expect(HOURS_DISCLOSURE).toContain("does not change any figure");
  });
});

describe("hourLabel and shareLabel", () => {
  it("pads the hour to two digits so the axis stays aligned", () => {
    expect(hourLabel(0)).toBe("00");
    expect(hourLabel(9)).toBe("09");
    expect(hourLabel(23)).toBe("23");
  });

  it("renders a share as percentage points", () => {
    expect(shareLabel(0.2979)).toBe("29.8%");
  });
});
