/**
 * The pool page's chart, drawn from the snapshot's own daily candles.
 *
 * ## Why this plots traded volume and not "Liquidity & Volume"
 *
 * The design's wide card draws two series, both in USD: the pool's liquidity over time and its
 * volume over time. The snapshot carries exactly one of those as a series.
 *
 *   - **Volume** is `Candle[5]`, one USD figure per recorded day. It is a real series.
 *   - **Liquidity** is `pool.reserveInUsd` — a *single* number for the whole pool, captured once.
 *     There is no history of it anywhere in the file, so a liquidity line would have to be
 *     invented, and a line drawn through one repeated value is not a flat market, it is a
 *     fabricated series. The card says so in words rather than drawing it.
 *
 * So the chart plots the one series the file really holds, at the same size and in the same
 * place the design gives the pair. A reader comparing the two screens sees the same shape of
 * card; the difference is that this one's line is measured.
 *
 * ## Why the window is a slice and not a fetch
 *
 * The design's 1D / 7D / 30D / 90D chips look like a request for a different range of data. Here
 * every candle is already in the snapshot, so the chips choose how many of the recorded days to
 * draw. Nothing is fetched, nothing is interpolated, and the shortest window is still bounded by
 * the file: asking for 90 days of a pool with 12 recorded days draws 12 and says so.
 */
import { formatRatio } from "../../../../core/format/pct.js";
import { formatUsd, formatUsdCompact } from "../../../../core/format/usd.js";
import { intervalAxisLabel, timeTicks } from "../../components/charts/time-ticks.js";
import type { AreaChartProps } from "../../components/charts/AreaChart.js";
import type { Candle } from "../../../../core/types/candle.js";

/**
 * The windows the card offers, in recorded days.
 *
 * ## Why these three and not the design's 1D / 7D / 30D / 90D
 *
 * The design's chips are drawn over an hourly series, where "1D" is twenty-four points and a
 * line has a shape. This page plots a *daily* series, so "1D" is exactly one candle — a window
 * in which the chart cannot be drawn at all, and which would therefore be a control that is
 * offered and then refuses. The shortest window here is 30 days, which is the shortest span a
 * daily series can show as a trend rather than as two points.
 *
 * The set is the design's own progression continued: 30 / 90 / 180, each three times the last.
 */
export const WINDOWS = [30, 90, 180] as const;

export type Window = (typeof WINDOWS)[number];

/** The default, which is the design's own default and the middle of the range. */
export const DEFAULT_WINDOW: Window = 90;

/** The last `days` candles, or all of them when the file is shorter than the window. */
export function windowOf(candles: readonly Candle[], days: number): readonly Candle[] {
  return candles.length <= days ? candles : candles.slice(candles.length - days);
}

/**
 * The chart's props, or `null` when there is no series to draw.
 *
 * `null` covers two cases the card words differently — no candle at all, and one candle — and it
 * returns nothing here because a chart drawn from one point would be a flat rule claiming
 * "nothing changed". The card states which case it is.
 */
export function volumeChart(
  candles: readonly Candle[],
  days: number,
): AreaChartProps | null {
  const rows = windowOf(candles, days);
  if (rows.length < 2) return null;

  const stamps = rows.map((row) => row[0]);

  return {
    series: [
      {
        key: "volume",
        label: "Traded volume",
        tone: 1,
        points: rows.map((row) => ({ x: row[0], y: row[5] })),
      },
    ],
    xTicks: timeTicks(stamps, "day"),
    formatY: formatUsdCompact,
    yAxisLabel: "USD traded",
    xAxisLabel: intervalAxisLabel("day"),
    summary: summaryOf(rows, days),
  };
}

/**
 * The caption, which is also the chart's accessible name.
 *
 * It names the span actually drawn rather than the span requested, because a 90-day chip over a
 * 12-day file draws 12 days — and a caption that repeated "90 days" would be the one claim on
 * this card that the picture contradicts.
 */
function summaryOf(rows: readonly Candle[], requested: number): string {
  const first = rows[0];
  const last = rows.at(-1);
  const span =
    first === undefined || last === undefined
      ? `${String(rows.length)} days`
      : `${String(rows.length)} recorded days, ${day(first[0])} to ${day(last[0])}`;
  const total = rows.reduce((sum, row) => sum + row[5], 0);
  const note =
    rows.length < requested
      ? ` The snapshot holds fewer than the ${String(requested)} days this window asks for, so ` +
        "every recorded day is drawn."
      : "";

  return `Traded volume by recorded day across ${span}, totalling ${formatUsd(total)}.${note}`;
}

/** A day whose volume dwarfs the rest of the window, and the sentence that says so. */
export type Outlier = {
  /** The day's own bucket start, as `YYYY-MM-DD`. */
  readonly date: string;
  /** The day's volume, formatted for prose. */
  readonly volume: string;
  /** How many times the window's median day it is, formatted as `207×`. */
  readonly multiple: string;
  /** The one sentence the card prints: what the shape is, and why the axis stays linear. */
  readonly sentence: string;
};

/**
 * The single day that flattens the plot, if there is one.
 *
 * ## Why this exists at all
 *
 * This pool's 90-day window has a median day of about $78 K and one day of about $16.1 M. On a
 * linear axis — which is the only correct axis for an additive quantity like traded volume — that
 * one day is 207 times the median, so the other 89 days compress into a band a few pixels tall
 * against the baseline. The plot is then *accurate and unreadable*, and an unreadable chart is
 * read as a broken chart.
 *
 * The three dishonest fixes are all rejected:
 *
 *   - **a logarithmic axis**, which would make the area under the line meaningless — the fill's
 *     whole job is to be proportional to the quantity, and `log-scale.ts` reserves logs for
 *     multiplicative quantities like a price ratio;
 *   - **clipping the axis** at some percentile, which hides a real recorded day;
 *   - **dropping the day**, which is the same lie as clipping but harder to notice.
 *
 * So the axis stays linear, nothing is removed, and the card *says* what the reader is looking at:
 * one named day, its size, and the multiple. The reader can then read the compressed band
 * correctly — as the normal range of this pool's trading — instead of as a chart that failed.
 *
 * ## Why "outlier" is a threshold and not a judgement
 *
 * `OUTLIER_MULTIPLE` is 10× the median. Below that the plot still shows a shape and needs no
 * explanation; above it the compressed band is the thing a reader would misread. The test is
 * arithmetic on the window's own numbers, so it is checkable, and it is stated in the sentence
 * rather than left for the reader to infer.
 */
export function outlierOf(rows: readonly Candle[]): Outlier | null {
  const volumes = rows.map((row) => row[5]).filter(Number.isFinite);
  if (volumes.length < 3) return null;

  const median = medianOf(volumes);
  if (!(median > 0)) return null;

  const largest = Math.max(...volumes);
  if (largest / median < OUTLIER_MULTIPLE) return null;

  const peak = rows.find((row) => row[5] === largest);
  if (peak === undefined) return null;

  const multiple = formatRatio(largest / median);

  return {
    date: day(peak[0]),
    volume: formatUsd(largest),
    multiple,
    sentence:
      `One day dominates the plot: ${day(peak[0])} traded ${formatUsd(largest)}, ${multiple} the ` +
      `median day of ${formatUsd(median)}. The axis is linear and nothing is clipped, so the ` +
      "other days compress toward the baseline.",
  };
}

/**
 * How many times the median bucket a single bucket must be before the plot needs explaining.
 *
 * Exported so the live page's hourly chart applies the same threshold: two charts of the same
 * product explaining compression at different multiples would be two answers to one question.
 */
export const OUTLIER_MULTIPLE = 10;

/**
 * The middle value, averaging the two middles on an even count.
 *
 * Shared with `live-chart.ts` for the same reason as the threshold: the median of a window is
 * arithmetic, not wording, and a second copy could disagree with this one.
 */
export function medianOf(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0;

  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function day(ts: number): string {
  return new Date(ts * 1000).toISOString().slice(0, 10);
}
