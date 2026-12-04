import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { widthSensitivity } from "../../../../core/engine/diagnosis/width-sensitivity.js";
import { computeBounds } from "../../../../core/engine/range/bounds.js";
import { fractionInRangeSeries } from "../../../../core/engine/range/fraction-in-range.js";
import { readSnapshot } from "../../../../adapters/storage/snapshot-reader.js";
import { simulate } from "../../../../core/engine/simulate.js";
import { typicalTier } from "../../../../core/fee/typical-tier.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { Summary } from "../../../../core/types/simulate-io.js";

/**
 * How far the score moves when only the range width changes.
 *
 * ## The finding these tests pin
 *
 * Sweeping `widthPct` from 1 to 99 with everything else fixed, the published score
 * rises monotonically on every pool and window tested, and it stops rising once every
 * close is inside the bounds. On Orca at 30 days it runs 44.5 -> 79.0 and holds from
 * ±35% outward.
 *
 * The cause is documented in `range-curve.ts`: of the four fee factors only
 * `fractionInRange` responds to width, and it can only rise. So the score cannot rank
 * two ranges the way a reader assumes — it is partly a description of width.
 *
 * ## Why the sweep is tested against the real engine
 *
 * The whole claim is that the score the card shows responds to width this way. A test
 * built on a synthetic summary would prove the arithmetic of the sweep and nothing
 * about the product. So the summary here comes from `simulate` on a committed
 * snapshot, and the time-in-range function is the one the engine uses.
 */

const DATA_DIR = fileURLToPath(new URL("../../../../data", import.meta.url));
const CONFIG = JSON.parse(
  readFileSync(new URL("../../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const ORCA = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
const DATE = "2026-12-04";

function orcaSummary(widthPct: number, lookbackDays = 30): { summary: Summary; candles: readonly Candle[]; entryPrice: number } {
  const snapshot = readSnapshot(DATA_DIR, ORCA, DATE);
  const tier = typicalTier(snapshot.pool.dex, CONFIG.feeTier)!.value;
  const params: SimParams = {
    size: 1000,
    widthPct,
    lookbackDays,
    model: "clmm",
    includeCosts: true,
    gasUsd: CONFIG.costs.gasUsd,
    swappedFraction: 0.5,
    feeTier: tier,
  };
  const output = simulate({
    pool: snapshot.pool,
    candles: snapshot.series.day,
    params,
    config: CONFIG,
    now: snapshot.fetchedAt,
    resultId: "width-sensitivity-test",
  });

  return {
    summary: output.summary,
    candles: snapshot.series.day.slice(-output.summary.daysSimulated),
    entryPrice: output.entryPrice,
  };
}

function sweepAt(widthPct: number, lookbackDays = 30) {
  const { summary, candles, entryPrice } = orcaSummary(widthPct, lookbackDays);

  return widthSensitivity({
    summary,
    config: CONFIG,
    widths: range(1, 99),
    timeInRangeAt: (width) => fractionInRangeSeries(candles, computeBounds(entryPrice, width)),
  });
}

function range(min: number, max: number): readonly number[] {
  const widths: number[] = [];
  for (let width = min; width <= max; width += 1) widths.push(width);
  return widths;
}

describe("widthSensitivity on the committed Orca snapshot", () => {
  it("never falls as the range widens", () => {
    // The claim. If a future engine change made width hurt the score, this fails and
    // the panel's sentence becomes false rather than merely stale.
    const sensitivity = sweepAt(10);

    expect(sensitivity).not.toBeNull();
    expect(sensitivity!.monotone).toBe(true);
  });

  it("starts at ±1% and covers every width it was given", () => {
    const sensitivity = sweepAt(10)!;

    expect(sensitivity.points).toHaveLength(99);
    expect(sensitivity.points[0]?.widthPct).toBe(1);
    expect(sensitivity.points[sensitivity.points.length - 1]?.widthPct).toBe(99);
  });

  it("measures the 30-day ±10% sweep as the recorded run did", () => {
    // 57.9 at ±1% and 92.4 at the top, so the width alone moves the score by 34.5.
    const sensitivity = sweepAt(10)!;

    expect(sensitivity.min.total).toBeCloseTo(57.9, 1);
    expect(sensitivity.min.widthPct).toBe(1);
    expect(sensitivity.span).toBeCloseTo(34.5, 1);
  });

  it("reports a plateau rather than calling the widest width the best one", () => {
    // The score tops out around ±35% once every close is in range. Calling that an
    // optimum would be the recommendation Session 22 exists to prevent, so the shape
    // is reported as a plateau and the widest width's score is carried alongside.
    const sensitivity = sweepAt(10)!;

    expect(sensitivity.plateaus).toBe(true);
    expect(sensitivity.max.widthPct).toBeLessThan(sensitivity.widest.widthPct);
    expect(sensitivity.widest.total).toBeCloseTo(sensitivity.max.total, 6);
  });

  it("gives the sweep a span worth printing at every width the card can ask for", () => {
    // The panel must not be a special case that only works at one position.
    for (const widthPct of [1, 5, 10, 30]) {
      const sensitivity = sweepAt(widthPct)!;

      expect(sensitivity.span).toBeGreaterThan(10);
      expect(sensitivity.monotone).toBe(true);
    }
  });

  it("holds on a 90-day window too, so the finding is not window-specific", () => {
    const sensitivity = sweepAt(10, 90)!;

    expect(sensitivity.monotone).toBe(true);
    expect(sensitivity.span).toBeGreaterThan(10);
  });
});

describe("the sweep's degenerate cases", () => {
  const { summary } = orcaSummary(10);

  it("returns null for a sweep of one width, which has no shape", () => {
    // A single point cannot show a trend, and a panel claiming one would be reading
    // meaning into a sample of one.
    const sensitivity = widthSensitivity({
      summary,
      config: CONFIG,
      widths: [10],
      timeInRangeAt: () => 0.5,
    });

    expect(sensitivity).toBeNull();
  });

  it("skips widths the engine could not evaluate instead of counting them as zero", () => {
    // A width with no measurable time in range is unknown, not bad. Treating it as
    // zero would manufacture a cliff in the curve.
    const sensitivity = widthSensitivity({
      summary,
      config: CONFIG,
      widths: [1, 5, 10, 20, 40],
      timeInRangeAt: (width) => (width === 10 ? null : 0.5),
    })!;

    expect(sensitivity.points.map((point) => point.widthPct)).toEqual([1, 5, 20, 40]);
  });

  it("returns null when every width was refused", () => {
    const sensitivity = widthSensitivity({
      summary,
      config: CONFIG,
      widths: [1, 5, 10],
      timeInRangeAt: () => null,
    });

    expect(sensitivity).toBeNull();
  });

  it("treats a difference inside floating-point noise as flat", () => {
    // A strict comparison would report a non-monotone sweep on a curve that is flat
    // to the last bit, and the panel would then print a shape that is not there.
    let index = 0;
    const sensitivity = widthSensitivity({
      summary,
      config: CONFIG,
      widths: [1, 2, 3],
      timeInRangeAt: () => {
        index += 1;
        return 0.5 - index * 1e-12;
      },
    })!;

    expect(sensitivity.monotone).toBe(true);
  });
});
