import { describe, it, expect } from "vitest";

import {
  sampleSentence,
  sizeNote,
  rollingStats,
} from "../../../../app/src/pages/rolling-entry/rolling-stats.js";
import type { Distribution } from "../../../../core/engine/rolling/percentiles.js";

/**
 * The five figures the rolling screen leads with, as data.
 *
 * The failure mode this guards against is the one every statistics screen has: a
 * `null` rendered as `0.00%`, which claims the median entry broke even — a
 * measurement nobody made. `summarizeOutcomes` returns `null` for every statistic
 * when nothing ran, so the renderer must have a branch-free way to show absence, and
 * this is it.
 */

const MEASURED: Distribution = {
  count: 187,
  failures: 0,
  winRate: 0.6631016042780749,
  median: 70.31,
  p5: -83.3,
  p95: 239.82,
  worst: -146.39,
  best: 512.44,
};

const EMPTY: Distribution = {
  count: 0,
  failures: 0,
  winRate: null,
  median: null,
  p5: null,
  p95: null,
  worst: null,
  best: null,
};

describe("rollingStats over a measured distribution", () => {
  const stats = rollingStats(MEASURED);

  it("returns the five figures the brief asks for, in order", () => {
    expect(stats.map((stat) => stat.label)).toEqual([
      "Win rate",
      "Median",
      "5th percentile",
      "95th percentile",
      "Worst entry",
    ]);
  });

  it("prints the measured Raydium numbers exactly", () => {
    expect(stats.map((stat) => stat.text)).toEqual([
      "66.3%",
      "+$70.31",
      "-$83.30",
      "+$239.82",
      "-$146.39",
    ]);
  });

  it("formats the win rate as a percentage of one, not as a count", () => {
    // `winRate` is a fraction. Printing it raw would show `0.663`, which reads as
    // 0.663% — a catastrophic misreading of the safest number on the screen.
    expect(stats[0]?.text).toBe("66.3%");
  });

  it("carries a visible note on every figure, because the vocabulary is not obvious", () => {
    for (const stat of stats) {
      expect(stat.note.length).toBeGreaterThan(0);
      expect(stat.missingReason).toBeNull();
    }
  });

  it("keys every figure by name, so a renderer never indexes by position", () => {
    expect(stats.map((stat) => stat.key)).toEqual(["winRate", "median", "p5", "p95", "worst"]);
  });

  it("signs the losses, so a negative figure cannot read as a gain", () => {
    expect(stats[2]?.text.startsWith("-")).toBe(true);
    expect(stats[4]?.text.startsWith("-")).toBe(true);
  });
});

describe("rollingStats when nothing was measured", () => {
  const stats = rollingStats(EMPTY);

  it("shows an em dash for every figure rather than a zero", () => {
    // A `0.00%` median would claim the median entry broke even. That is a
    // measurement, and it was never made.
    for (const stat of stats) {
      expect(stat.text).toBe("\u2014");
    }
  });

  it("says why each figure is absent", () => {
    for (const stat of stats) {
      expect(stat.missingReason).toContain("No entry date could be simulated");
    }
  });

  it("keeps the label and the note, so the reader still knows what is missing", () => {
    expect(stats[0]?.label).toBe("Win rate");
    expect(stats[0]?.note.length).toBeGreaterThan(0);
  });
});

describe("rollingStats over a partial distribution", () => {
  it("treats each null independently rather than withholding the whole block", () => {
    // `summarizeOutcomes` is all-or-nothing today, but the renderer must not assume
    // that: a future percentile that cannot be computed should not blank the others.
    const partial: Distribution = { ...MEASURED, p95: null };
    const stats = rollingStats(partial);

    expect(stats[3]?.text).toBe("\u2014");
    expect(stats[3]?.missingReason).not.toBeNull();
    expect(stats[1]?.text).toBe("+$70.31");
    expect(stats[1]?.missingReason).toBeNull();
  });
});

describe("sampleSentence", () => {
  it("names the sample count, because a median of 4 and a median of 482 look alike", () => {
    expect(sampleSentence(MEASURED)).toBe("Computed over 187 entry dates.");
  });

  it("uses the singular for one entry date", () => {
    expect(sampleSentence({ ...MEASURED, count: 1 })).toBe("Computed over 1 entry date.");
  });

  it("names the failures separately rather than folding them into the count", () => {
    // Bad windows cluster in the markets where a range is most likely to break, so
    // dropping them would bias the distribution upward.
    expect(sampleSentence({ ...MEASURED, failures: 3 })).toBe(
      "Computed over 187 entry dates. 3 other dates could not be simulated.",
    );
  });

  it("uses the singular for one failure", () => {
    expect(sampleSentence({ ...MEASURED, failures: 1 })).toContain("1 other date could not");
  });

  it("says nothing was simulated when the count is zero, without a dash count", () => {
    expect(sampleSentence(EMPTY)).toBe("No entry date in this snapshot could be simulated.");
  });
});

describe("sizeNote", () => {
  it("names the position size, because a dollar figure needs a denominator", () => {
    expect(sizeNote(1000)).toBe(
      "Every entry is the same $1,000.00 position over the same range, on a fresh entry date.",
    );
  });

  it("formats the size the way the rest of the surface does", () => {
    expect(sizeNote(1234.5)).toContain("$1,234.50");
  });
});
