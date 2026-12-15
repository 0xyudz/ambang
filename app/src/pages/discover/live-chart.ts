/**
 * The live pool page's chart, drawn from the hourly candles the response carried.
 *
 * ## Why this is not `pool-chart.ts`
 *
 * The committed card plots a *daily* series and every word on it says "day" and "snapshot".
 * A live record carries **hourly** candles — `fetchOhlcvWithCompletion` requests timeframe
 * `hour` — so reusing that module verbatim would print "recorded days" over an hourly axis,
 * and its 30 / 90 / 180-day chips would ask for a window a fifteen-row payload cannot fill.
 * Measured on the real Starknet / SOL pool: the day series held one candle, the hourly series
 * held fifteen.
 *
 * What *is* shared is the arithmetic and the shape: the same `AreaChart`, the same tick
 * picker with `"hour"` as the interval, the same linear axis, and the same
 * `OUTLIER_MULTIPLE` threshold imported from `pool-chart.ts` so the two charts explain
 * compression at the same multiple.
 *
 * ## Why liquidity is still not drawn
 *
 * Exactly as on the committed page: `liquidityUsd` is one number for the whole pool, captured
 * once. There is no liquidity series in the response, so a line through it would be invented.
 * The card keeps the design's slot and says so in words.
 */
import { formatRatio } from "../../../../core/format/pct.js";
import { formatUsd, formatUsdCompact } from "../../../../core/format/usd.js";
import { intervalAxisLabel, timeTicks } from "../../components/charts/time-ticks.js";
import { OUTLIER_MULTIPLE, medianOf } from "./pool-chart.js";
import { hourStamp } from "./live-facts.js";
import type { AreaChartProps } from "../../components/charts/AreaChart.js";
import type { Candle } from "../../../../core/types/candle.js";

/**
 * The windows the card offers, in recorded hours.
 *
 * The committed card offers 30 / 90 / 180 days because its series is daily. An hourly series
 * is a different resolution, so the honest windows are hours too: a day, three days, a week.
 * Every one is a slice of the candles already in hand — nothing is fetched.
 */
export const LIVE_WINDOWS = [24, 72, 168] as const;

export type LiveWindow = (typeof LIVE_WINDOWS)[number];

/** The default: one day of hourly buckets, the shortest span a reader expects from a live read. */
export const DEFAULT_LIVE_WINDOW: LiveWindow = 24;

/** The last `hours` candles, or all of them when the response is shorter than the window. */
export function hoursOf(candles: readonly Candle[], hours: number): readonly Candle[] {
  return candles.length <= hours ? candles : candles.slice(candles.length - hours);
}

/** How the chip labels a window: `24H`, `3D`, `7D`. */
export function windowLabel(hours: LiveWindow): string {
  return hours >= 24 && hours % 24 === 0 ? `${String(hours / 24)}D` : `${String(hours)}H`;
}

/**
 * The chart's props, or `null` when there is nothing to draw.
 *
 * `null` covers both cases the card words differently — no candle, and one candle — because a
 * line drawn from one point is a flat rule claiming nothing changed.
 */
export function liveVolumeChart(
  candles: readonly Candle[],
  hours: number,
): AreaChartProps | null {
  const rows = hoursOf(candles, hours);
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
    xTicks: timeTicks(stamps, "hour"),
    formatY: formatUsdCompact,
    yAxisLabel: "USD traded",
    xAxisLabel: intervalAxisLabel("hour"),
    summary: summaryOf(rows, hours),
  };
}

/** The caption, which names the span actually drawn rather than the span requested. */
function summaryOf(rows: readonly Candle[], requested: number): string {
  const first = rows[0];
  const last = rows.at(-1);
  const span =
    first === undefined || last === undefined
      ? `${String(rows.length)} hours`
      : `${String(rows.length)} recorded hours, ${hourStamp(first[0])} to ${hourStamp(last[0])}`;
  const total = rows.reduce((sum, row) => sum + row[5], 0);
  const note =
    rows.length < requested
      ? ` The response holds fewer than the ${String(requested)} hours this window asks for, so ` +
        "every recorded hour is drawn."
      : "";

  return `Traded volume by recorded hour across ${span}, totalling ${formatUsd(total)}.${note}`;
}

/** An hour whose volume dwarfs the rest of the window, and the sentence that says so. */
export type LiveOutlier = {
  readonly sentence: string;
};

/**
 * The single hour that flattens the plot, if there is one.
 *
 * The same test as the committed card's — `OUTLIER_MULTIPLE` times the window's median — and
 * the same three rejected fixes: no log axis, no clipped axis, no dropped bucket. Only the
 * unit differs, because this series is hourly.
 */
export function liveOutlierOf(rows: readonly Candle[]): LiveOutlier | null {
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
    sentence:
      `One hour dominates the plot: ${hourStamp(peak[0])} traded ${formatUsd(largest)}, ` +
      `${multiple} the median hour of ${formatUsd(median)}. The axis is linear and nothing is ` +
      "clipped, so the other hours compress toward the baseline.",
  };
}
