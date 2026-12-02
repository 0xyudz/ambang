import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { widthContext } from "../../../../app/src/pages/configurator/width-context.js";
import { fractionInRangeSeries } from "../../../../core/engine/range/fraction-in-range.js";
import { computeBounds } from "../../../../core/engine/range/bounds.js";
import type { Candle } from "../../../../core/types/candle.js";

/**
 * The slider's context line is a measured claim or nothing.
 *
 * The dangerous failure is not a wrong percentage — it is a *present* percentage
 * for a window that was never measured, because "0% of days in range" reads as a
 * finding and is actually an absence. Every refusal case below asserts `null`, so
 * the caller has nothing to render.
 *
 * Fixture: the committed Raydium snapshot, unmodified.
 */

const SNAPSHOT = JSON.parse(
  readFileSync(
    new URL(
      "../../../../data/snapshots/3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv/2026-12-02.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as { readonly series: { readonly day: readonly Candle[] } };

const CANDLES = SNAPSHOT.series.day;

describe("widthContext reports the measured fraction", () => {
  it("returns the same fraction the engine would report for the window", () => {
    const context = widthContext(CANDLES, 10, 90);

    expect(context).not.toBeNull();
    if (context === null) return;

    const window = CANDLES.slice(CANDLES.length - 90);
    const bounds = computeBounds(window[0]![4], 10);
    expect(context.fractionInRange).toBe(fractionInRangeSeries(window, bounds));
    expect(context.days).toBe(90);
  });

  it("rises as the width widens, because more of each day sits inside", () => {
    const narrow = widthContext(CANDLES, 5, 90)!;
    const medium = widthContext(CANDLES, 25, 90)!;
    const wide = widthContext(CANDLES, 50, 90)!;

    expect(medium.fractionInRange).toBeGreaterThan(narrow.fractionInRange);
    expect(wide.fractionInRange).toBeGreaterThan(medium.fractionInRange);
  });

  it("stays within the unit interval", () => {
    for (const width of [1, 10, 30, 60, 99]) {
      const context = widthContext(CANDLES, width, 90)!;
      expect(context.fractionInRange).toBeGreaterThanOrEqual(0);
      expect(context.fractionInRange).toBeLessThanOrEqual(1);
    }
  });

  it("uses the requested window, not the whole series", () => {
    expect(widthContext(CANDLES, 10, 30)!.days).toBe(30);
    expect(widthContext(CANDLES, 10, 180)!.days).toBe(180);
  });
});

describe("widthContext returns null rather than an unmeasured zero", () => {
  it("refuses an empty series", () => {
    expect(widthContext([], 10, 90)).toBeNull();
  });

  it("refuses a window longer than the history", () => {
    expect(widthContext(CANDLES, 10, 900)).toBeNull();
  });

  it("refuses a width the engine cannot build bounds for", () => {
    // 100% half-width puts the lower bound at zero. The slider reports the width
    // itself; this line simply has nothing to say.
    expect(widthContext(CANDLES, 100, 90)).toBeNull();
  });

  it("refuses a non-positive or non-finite width", () => {
    for (const width of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(widthContext(CANDLES, width, 90)).toBeNull();
    }
  });

  it("refuses a zero lookback instead of returning the whole series", () => {
    // `slice(length - 0)` is the whole array, which would silently answer a
    // question about 216 days when the user asked for none.
    expect(widthContext(CANDLES, 10, 0)).toBeNull();
  });

  it("refuses a series whose first close is zero, which has no valid centre", () => {
    const broken: readonly Candle[] = [[1_777_507_200, 0, 0, 0, 0, 0]];

    expect(widthContext(broken, 10, 1)).toBeNull();
  });
});
