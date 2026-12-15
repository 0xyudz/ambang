/**
 * A slice of recorded closes, as the props of a price chart.
 *
 * ## Why this is shared between the Planner and the configurator
 *
 * Both screens plot the same thing for the same reason: the closes this pool actually printed
 * over a window, because a *price* is a level and its chart's axis is the range it moved through.
 * The Planner's overview and the configurator's "window this run would replay" differ in their
 * closing sentence and in nothing else, so the slice, the bucket width, the axis label and the
 * caption are derived once here. Two copies would eventually disagree about which rows the window
 * covers, and the copy that drifts would be the one on the page nobody opened that day.
 *
 * ## Why the caption is a parameter
 *
 * The caption is the chart's accessible name, and it is the one place the two callers say
 * something different: the configurator says "this is the series the run would replay", the
 * Planner says "this is the pool's recorded history". Neither sentence is decoration — each
 * names what the picture is *of* — so it is passed in rather than averaged into something that
 * fits both and describes neither.
 *
 * ## Why a one-row window is `null`
 *
 * A line needs two points to have a direction. One candle drawn as a chart is a flat rule
 * claiming "nothing changed" over a window the file barely covers, so the caller is told there is
 * nothing to draw and says why.
 */
import { detectInterval } from "../../../../core/engine/detect-interval.js";
import { formatUsdPrice } from "../../../../core/format/usd.js";
import { COMMITTED_WORDS } from "../configurator/sizing-subject.js";
import { isUsableWindow } from "../configurator/bounds-preview.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { SeriesWords } from "../configurator/sizing-subject.js";

/** How many seconds one bucket covers, per interval the engine can measure. */
const STEP_SECONDS = { day: 86_400, hour: 3_600 } as const;

/** Everything `PriceChart` needs, plus the rows themselves for a caller that wants to count them. */
export type PriceWindow = {
  readonly rows: readonly Candle[];
  /** The caption, which is also the chart's accessible name. */
  readonly summary: string;
  readonly stepSeconds: number;
  readonly axisLabel: string;
};

/**
 * The last `days` closes, or `null` when they cannot be drawn.
 *
 * `closing` is appended to the measured sentence, so the two halves read as one: what the picture
 * covers, then what it is not.
 */
export function priceWindow(
  candles: readonly Candle[],
  days: number,
  closing: string,
  words: SeriesWords = COMMITTED_WORDS,
): PriceWindow | null {
  if (!isUsableWindow(candles, days)) return null;

  const rows = candles.slice(candles.length - days);
  if (rows.length < 2) return null;

  const interval = detectInterval(rows);
  const step = interval === "hour" ? STEP_SECONDS.hour : STEP_SECONDS.day;

  return {
    rows,
    summary: summaryOf({ rows, requested: days, interval, closing, words }),
    stepSeconds: step,
    axisLabel: interval === "hour" ? "hour of the window, UTC" : "day of the window",
  };
}

/**
 * The measured half of the caption: the span drawn, the range covered, then the caller's clause.
 *
 * It names the span actually drawn rather than the span requested, because a 90-day window over a
 * 12-day file draws 12 days — and a caption repeating "90 days" would be the one claim on the card
 * the picture contradicts.
 *
 * ## Why the short-window clause takes its words from the caller
 *
 * The clause used to read "This snapshot holds fewer than the 90 days this window asks for". A live
 * response carries hourly candles, so the same clause would tell a reader that fifteen hours were
 * fifteen days — the one error this module's span label exists to prevent, restated in prose. The
 * caller's vocabulary names the source and the unit; the committed path is unchanged.
 */
function summaryOf({
  rows,
  requested,
  interval,
  closing,
  words,
}: {
  readonly rows: readonly Candle[];
  readonly requested: number;
  readonly interval: string | null;
  readonly closing: string;
  readonly words: SeriesWords;
}): string {
  const first = rows[0];
  const last = rows.at(-1);
  if (first === undefined || last === undefined) return "The window has no candle to draw.";

  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (const row of rows) {
    if (row[3] < low) low = row[3];
    if (row[2] > high) high = row[2];
  }

  const unit = interval === "hour" ? "hours" : "days";
  const short =
    rows.length < requested
      ? ` This ${words.series} holds fewer than the ${String(requested)} ${words.units} this ` +
        "window asks for, so every recorded close is drawn."
      : "";

  return (
    `Recorded closes across ${String(rows.length)} ${unit}, ${day(first[0])} to ` +
    `${day(last[0])}, ranging ${formatUsdPrice(low)} to ${formatUsdPrice(high)}. ${closing}${short}`
  );
}

function day(ts: number): string {
  return new Date(ts * 1000).toISOString().slice(0, 10);
}
