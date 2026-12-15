/**
 * Whether a series' rows actually sit on the boundaries of the resolution it is filed as.
 *
 * ## The defect this closes
 *
 * `core/engine/detect-interval.ts` measures the **median** gap and returns `"day"` or
 * `"hour"`. That is the right design for a labelling function, and the file argues for
 * it well: real series have holes, and a first-gap rule would be at the mercy of which
 * gap it happened to read.
 *
 * The consequence is that a series which is *mostly* daily and partly hourly still has a
 * median of one day. It is therefore labelled `"day"`, and `core/engine/interval.ts`
 * multiplies every row by 24 hours when it computes `spanDays`. A spliced hourly row is
 * counted as a whole day, so the reported window is longer than the data — the direction
 * of error that flatters a position. Market D-6 records the gap: "a mislabelled series is
 * not refused".
 *
 * ## Why this is not part of `detect-interval.ts`
 *
 * The roadmap is explicit that the labelling function must not be repurposed. Turning
 * `detectInterval` into a validator would change what its `null` means and would make one
 * function answer two questions — "which resolution is this?" and "may it be used?".
 * Those are different questions with different callers: `assemble-summary` and
 * `historical-observations` want the label and must keep working on any series a reader
 * built. So the label stays an inference and this module is the check that runs after it,
 * at the point the bytes become evidence.
 *
 * ## The rule, and why it is only this rule
 *
 * A candle's timestamp labels the **start** of its bucket (`core/types/candle.ts`), so a
 * daily candle is always at a multiple of 86 400 and an hourly one at a multiple of
 * 3 600. A daily row at midday is not a daily candle: it is a row from a different
 * resolution or an edited timestamp, and either way `spanDays` counts it as a full day.
 * So every row must lie on its series' own bucket boundary.
 *
 * **Nothing about gaps is checked, and that is deliberate.** Two facts from the committed
 * corpus make a gap rule unsafe in both directions:
 *
 * 1. **A hole is not a defect.** The daily series have real gaps of one, two and three
 *    days, and `detect-interval.ts` is built around that.
 * 2. **A gap cannot reveal mixing in an hourly series.** Once every row is hour-aligned,
 *    every gap is a whole number of hours *by arithmetic* — including a 24-hour gap
 *    produced by a daily row. And the committed `4sC7TF…` hourly series contains a
 *    70-hour gap, so refusing a 24-hour one would refuse real data while permitting a
 *    larger version of the same shape.
 *
 * ## What this therefore does *not* establish
 *
 * It catches a daily series containing sub-day rows, and any series containing a row that
 * is not on a bucket boundary. It does **not** catch an hourly series containing daily
 * rows, because a daily row is hour-aligned and the resulting 24-hour gap is
 * indistinguishable from the real 70-hour holes. That residual is recorded rather than
 * papered over: catching it needs a declared interval and a maximum-gap policy, which is
 * the same product decision as Q-2 and is not invented here.
 */
import type { Candle } from "../types/candle.js";
import type { SeriesInterval } from "../types/series-interval.js";
import type { CandleProblem } from "./candles.js";

/** Seconds covered by one bucket of each resolution, matching `candleSeconds`. */
const BUCKET_SECONDS: Readonly<Record<SeriesInterval, number>> = {
  day: 86_400,
  hour: 3_600,
};

/**
 * Every row that is not on a boundary of the claimed resolution.
 *
 * The interval is a parameter rather than something measured here, and that is
 * deliberate: the caller knows which series it is reading — `snapshot-reader` iterates the
 * keys of `series` — so passing the name keeps this a check rather than a second guess. A
 * caller that passes the wrong name gets a refusal, which is the safe direction:
 * `detectInterval` would have silently relabelled the data instead.
 *
 * Returns findings rather than throwing, for the same reason `describeCandleProblems`
 * does: `parseSnapshot` turns them into a refusal, and a screen could render them.
 */
export function describeResolutionProblems(
  candles: readonly Candle[],
  interval: SeriesInterval,
): readonly CandleProblem[] {
  const width = BUCKET_SECONDS[interval];
  const problems: CandleProblem[] = [];

  candles.forEach((candle, index) => {
    const timestamp = candle[0];
    if (timestamp % width === 0) return;

    problems.push({
      index,
      problem:
        `row ${index} timestamp ${timestamp} is not on a ${interval} boundary; ` +
        `a ${interval} candle starts at a multiple of ${width} seconds, ` +
        "so this row is from a different resolution or its timestamp was edited",
    });
  });

  return problems;
}
