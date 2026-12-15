/**
 * Tick labels for a time axis, taken from the rows a chart is drawing.
 *
 * ## Why these are picked from the data and not stepped arithmetically
 *
 * A "round" epoch second is meaningless to a reader, so the usual `niceTicks` rule does not
 * apply: the labels have to name instants the source actually reported. Picking them out of the
 * row list means every label points at a bucket that exists, which is also what lets a reader
 * match a tick against the table beneath the chart. A computed timestamp could name an hour the
 * source skipped, and the label would then sit over nothing.
 *
 * ## Why the format follows the interval and not the span
 *
 * A daily bucket has no meaningful hour. Printing one made five labels on a daily axis all end in
 * `00:00` — the defect `price-chart-axis.ts` records — which tells the reader the axis is finer
 * than the data and hides which days the window covers. So the interval decides: a date alone at
 * a day or wider, and the hour kept below it.
 *
 * ## Why the first and last labels are anchored inside the frame
 *
 * A middle-anchored label at the very edge of a plot is always half outside it. Measured on the
 * price chart, the last label was cut in half by the SVG's own edge and the first overhung the
 * value axis's labels. The two ends therefore anchor inward while their ticks stay exactly where
 * the data is.
 */
import type { SeriesInterval } from "../../../../core/types/series-interval.js";

/** One named position on the axis. */
export type TimeTick = { readonly value: number; readonly label: string };

/** How many labels an axis aims for when the caller does not say. */
export const DEFAULT_TIME_TICKS = 5;

/**
 * Evenly spaced rows, always including the first and the last.
 *
 * `stamps` must be in ascending order, which is what a candle series is. A caller with fewer
 * stamps than the target gets every one of them: a four-day window labelled on all four days is
 * readable, and thinning it to two would throw away information for no gain.
 */
export function timeTicks(
  stamps: readonly number[],
  interval: SeriesInterval | null,
  target: number = DEFAULT_TIME_TICKS,
): readonly TimeTick[] {
  if (stamps.length === 0) return [];

  const wanted = Math.max(2, target);
  if (stamps.length <= wanted) {
    return stamps.map((value) => ({ value, label: tickLabel(value, interval) }));
  }

  const step = (stamps.length - 1) / (wanted - 1);
  const last = stamps[stamps.length - 1]!;

  return Array.from({ length: wanted }, (_, index) => {
    // `Math.round` rather than `floor` so the spacing stays even at both ends; the index is
    // clamped because a rounding error at the last step would read past the array.
    const picked = stamps[Math.min(stamps.length - 1, Math.round(index * step))] ?? last;
    return { value: picked, label: tickLabel(picked, interval) };
  });
}

/**
 * A tick's text, in the series' own bucket width.
 *
 * `interval` is `null` when the series was too short for the engine to measure one. A day is
 * assumed there, because a day is the only width the engine is fed on a short window — and
 * printing an hour would be a finer claim than the data supports.
 */
export function tickLabel(ts: number, interval: SeriesInterval | null): string {
  const iso = new Date(ts * 1000).toISOString();
  if (interval === "hour") return iso.slice(5, 16).replace("T", " ");

  return iso.slice(0, 10);
}

/** What a time axis measures, said once at its end. */
export function intervalAxisLabel(interval: SeriesInterval | null): string {
  return interval === "hour" ? "hour of the window" : "day of the window";
}
