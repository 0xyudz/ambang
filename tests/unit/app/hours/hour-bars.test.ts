import { describe, expect, it } from "vitest";

import { hourBars, hourDomain } from "../../../../app/src/pages/hours/hour-bars.js";
import { PLOT } from "../../../../app/src/components/charts/chart-geometry.js";
import type { HourBucket } from "../../../../core/types/trading-hours.js";

/**
 * The bar geometry, as arithmetic.
 *
 * ## Why the empty hours are tested
 *
 * A chart that skipped empty hours would draw fewer than 24 bars, and the reader
 * counting the gap between two labelled hours would count the wrong number. The
 * clock has to stay a clock even when an hour traded nothing, so "always 24
 * slots" is the property this file pins.
 *
 * ## Why the highlight set is tested against the profile's own list
 *
 * The sentence above the chart names four hours by clock time. If the chart
 * derived its own top four it could highlight a different set and both would look
 * internally consistent -- which is the failure mode a screenshot review would
 * never catch.
 */

function bucket(hour: number, meanVolumeUsd: number): HourBucket {
  return { hour, volumeUsd: meanVolumeUsd * 24, candles: 24, meanVolumeUsd, share: 1 / 24 };
}

describe("hourBars", () => {
  it("draws 24 slots even when only some hours have data", () => {
    const bars = hourBars([bucket(3, 100), bucket(4, 200)], [bucket(4, 200)]);

    expect(bars).toHaveLength(24);
    expect(bars.map((bar) => bar.hour)).toEqual(Array.from({ length: 24 }, (_, hour) => hour));
  });

  it("gives an hour with no data a zero-height bar rather than omitting it", () => {
    const bars = hourBars([bucket(3, 100)], [bucket(3, 100)]);
    const empty = bars[7];

    expect(empty?.fraction).toBe(0);
    expect(empty?.y).toBe(PLOT.bottom);
  });

  it("scales the busiest hour to the full plot height", () => {
    const bars = hourBars([bucket(3, 100), bucket(4, 400)], [bucket(4, 400)]);
    const peak = bars[4];

    expect(peak?.fraction).toBe(1);
    expect(peak?.y).toBe(PLOT.top);
  });

  it("keeps every bar inside the plot area", () => {
    const bars = hourBars([bucket(0, 1), bucket(23, 500)], [bucket(23, 500)]);

    for (const bar of bars) {
      expect(bar.x).toBeGreaterThanOrEqual(PLOT.left);
      expect(bar.x + bar.width).toBeLessThanOrEqual(PLOT.right);
      expect(bar.y).toBeGreaterThanOrEqual(PLOT.top);
      expect(bar.y).toBeLessThanOrEqual(PLOT.bottom);
    }
  });

  it("highlights exactly the hours it is given", () => {
    // Not the top four by its own arithmetic -- the set the sentence used.
    const top = [bucket(2, 300), bucket(9, 250)];
    const bars = hourBars([bucket(2, 300), bucket(9, 250), bucket(14, 200)], top);

    expect(bars.filter((bar) => bar.highlighted).map((bar) => bar.hour)).toEqual([2, 9]);
  });

  it("survives a profile whose peak is zero without producing NaN", () => {
    // `peak > 0` guards the division. A NaN `y` would make the whole SVG path
    // invalid, and the chart would vanish rather than look empty.
    const bars = hourBars([bucket(3, 0)], []);

    for (const bar of bars) {
      expect(Number.isFinite(bar.fraction)).toBe(true);
      expect(Number.isFinite(bar.y)).toBe(true);
    }
  });
});

describe("hourDomain", () => {
  it("runs from zero to the busiest hour", () => {
    expect(hourDomain([bucket(3, 100), bucket(4, 400)])).toEqual({ min: 0, max: 400 });
  });

  it("returns a non-degenerate domain when there is no volume", () => {
    // A `0..0` domain would make `yScaleOf` divide by zero. The chart is only
    // drawn for a real profile, so this is a defensive floor, not a claim.
    expect(hourDomain([bucket(3, 0)])).toEqual({ min: 0, max: 1 });
  });
});
