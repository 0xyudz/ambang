import { describe, it, expect } from "vitest";

import { periodProfile } from "../../../core/format/period-profile.js";
import {
  ownWidthNote,
  profileShape,
  profileSummary,
  thinSampleCaveat,
} from "../../../core/format/stability-profile-copy.js";
import type { StabilityCell, StabilityGrid, StabilityRow } from "../../../core/types/stability.js";

/**
 * These sentences carry the screen's finding, so the tests pin what they may claim.
 *
 * The three rules:
 *
 *   1. The subject is the width. No sentence may call the pool or the token unstable.
 *   2. The worst period is always named with its length. A share without its period
 *      is a number the reader cannot act on.
 *   3. A thin sample is disclosed, not hidden. The 120-day point on the committed
 *      snapshots rests on 27 starting points against 212 for the 7-day point, and
 *      drawing them as equal dots without saying so is the screen's biggest
 *      overstatement.
 */

const DAYS = [7, 14, 30, 60, 120];

function cell(windowDays: number, survival: number | null, windows = 100): StabilityCell {
  return { widthPct: 15, windowDays, survival, windows, failures: 0 };
}

function row(widthPct: number, shares: readonly (number | null)[], windows = 100): StabilityRow {
  const cells = shares.map((share, index) => cell(DAYS[index]!, share, windows));
  const measurable = shares.filter((share): share is number => share !== null);

  return {
    widthPct,
    cells,
    worstSurvival: measurable.length === 0 ? null : Math.min(...measurable),
    bestSurvival: measurable.length === 0 ? null : Math.max(...measurable),
  };
}

function gridOf(rows: readonly StabilityRow[]): StabilityGrid {
  return {
    widthsPct: rows.map((entry) => entry.widthPct),
    windowDays: DAYS,
    rows,
    robustWidthPct: null,
    survivalTarget: 0.8,
  };
}

const ORCA = gridOf([row(15, [0.94, 0.88, 0.83, 0.82, 0.96])]);

describe("profileSummary", () => {
  const summary = profileSummary(periodProfile(ORCA, 15)!);

  it("names the width it describes", () => {
    expect(summary).toContain("±15%");
  });

  it("names both ends with their period lengths", () => {
    // "82% to 96%" without the lengths would be a range with no direction: a reader
    // could not tell which period they should avoid.
    expect(summary).toContain("82%");
    expect(summary).toContain("96%");
    expect(summary).toContain("60 days");
    expect(summary).toContain("120 days");
  });

  it("reports the spread as a distance in points", () => {
    expect(summary).toContain("14 point spread");
  });

  it("does not tell the reader which period to pick", () => {
    expect(summary).not.toMatch(/\buse\b|\bshould\b|\brecommend|\bchoose\b/i);
  });

  it("says a flat profile was flat rather than inventing a range", () => {
    const flat = profileSummary(periodProfile(gridOf([row(10, [0.9, 0.9, 0.9, 0.9, 0.9])]), 10)!);

    expect(flat).toContain("same share at every period");
    expect(flat).not.toContain("spread");
  });

  it("says so when nothing could be measured", () => {
    const none = profileSummary(
      periodProfile(gridOf([row(10, [null, null, null, null, null])]), 10)!,
    );

    expect(none).toMatch(/could not be measured/i);
    // The one claim it must not make: that a share was computed. A fabricated zero
    // would read "0% of starts ended ahead", which is the most alarming sentence the
    // screen can print and the least true.
    expect(none).not.toContain("ended ahead");
  });

  it("says so when only one period was measured", () => {
    const single = profileSummary(
      periodProfile(gridOf([row(10, [0.9, null, null, null, null])]), 10)!,
    );

    expect(single).toContain("one period length only");
    expect(single).not.toContain("spread");
  });
});

describe("profileShape", () => {
  it("names the weakest period and both ends when the profile dips", () => {
    const profile = periodProfile(ORCA, 15)!;
    const shape = profileShape(profile, false);

    expect(shape).toContain("60 days");
    expect(shape).toContain("82%");
    expect(shape).toContain("96%");
  });

  it("says the direction did not change when the profile only rises", () => {
    const shape = profileShape(periodProfile(gridOf([row(10, [0.82, 0.87, 0.89, 0.89, 0.98])]), 10)!, true);

    expect(shape).toContain("not its direction");
  });

  it("says nothing when there is nothing to compare", () => {
    const profile = periodProfile(gridOf([row(10, [0.9, null, null, null, null])]), 10)!;
    expect(profileShape(profile, true)).toBe("");
  });

  it("never calls the pool unstable", () => {
    // The one-question contract: the subject is the width.
    expect(profileShape(periodProfile(ORCA, 15)!, false)).not.toMatch(/pool|token|venue/i);
  });
});

describe("ownWidthNote", () => {
  it("is silent when the reader's width is the one already drawn", () => {
    // The reading under the chart describes it. Printing the same sentence in the
    // headline as well would state one measurement twice, a screen apart.
    expect(ownWidthNote(periodProfile(ORCA, 15)!, 15, 15)).toBeNull();
  });

  it("speaks up once the reader moves to a different width", () => {
    // At that point the headline is the only place their own number appears.
    const note = ownWidthNote(periodProfile(ORCA, 15)!, 15, 10);

    expect(note).toContain("Your position, ±15%");
    expect(note).toContain("82%");
    expect(note).toContain("96%");
  });

  it("reports a width the grid never measured, whatever is drawn", () => {
    // The selector falls back to the narrowest width; this sentence is how the
    // reader learns that is what happened.
    expect(ownWidthNote(null, 42, 1)).toContain("±42% is not one of the widths this grid measured");
  });

  it("returns null rather than an empty string, so the caller renders nothing", () => {
    // An empty paragraph is not the same thing as no paragraph to a screen reader.
    expect(ownWidthNote(periodProfile(ORCA, 15)!, 15, 15)).toBeNull();
    expect(ownWidthNote(null, 42, 1)).not.toBe("");
  });
});

describe("thinSampleCaveat", () => {
  it("is silent when the worst period rests on a thick sample", () => {
    // 100 windows against a minimum of 10 is five times the bar; no caveat needed.
    expect(thinSampleCaveat(periodProfile(ORCA, 15)!, 10)).toBe("");
  });

  it("speaks up when the worst period rests on a thin sample", () => {
    // The real 120-day case on SKHY: 27 starting points.
    const thin = gridOf([row(15, [0.94, 0.88, 0.83, 0.9, 0.27], 12)]);
    const caveat = thinSampleCaveat(periodProfile(thin, 15)!, 10);

    expect(caveat).toContain("12 starting points");
    expect(caveat).toContain("least certain");
  });

  it("says nothing when nothing was measured, because there is no sample to doubt", () => {
    const none = gridOf([row(10, [null, null, null, null, null], 0)]);
    expect(thinSampleCaveat(periodProfile(none, 10)!, 10)).toBe("");
  });

  it("uses the singular for a sample of one", () => {
    const one = gridOf([row(10, [0.5, 0.6, 0.7, 0.8, 0.1], 1)]);
    expect(thinSampleCaveat(periodProfile(one, 10)!, 10)).toContain("1 starting point,");
  });
});
