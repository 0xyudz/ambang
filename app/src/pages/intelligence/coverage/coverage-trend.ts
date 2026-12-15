/**
 * The one coverage series this build can actually draw: hours observed per UTC day.
 *
 * ## Why this is not the mockup's "Coverage Trend"
 *
 * The mockup plots a *coverage score* over time — a percentage of the world Ambang sees, measured
 * on a schedule, against a target band. Neither the score nor the schedule exists: there is one
 * committed file per pool per day, each describing only itself, so a line through those files
 * would be a line through snapshots of different pools at different depths.
 *
 * What the file does contain is its own holes. The hourly series runs from its first to its newest
 * candle, and the hours in between that it does not carry are countable — `findGaps` counts them
 * for the table on Historical Market Analysis, and this counts the same thing per day. That is a
 * real measurement of *one recording's* completeness, and the card says so in its own words so it
 * cannot be read as a coverage score.
 *
 * ## Why there is no target line
 *
 * A target of "95%" would be a policy this deployment never set. The chart therefore draws the
 * observation and a 24-row reference in the axis label only; the sentence under it states that
 * Ambang has no coverage target to compare against, which is the honest version of the mockup's
 * dashed band.
 *
 * ## Why the first and newest day are kept rather than dropped
 *
 * They are partial because the recorded window starts and ends mid-day, not because the source
 * dropped rows. Dropping them would hide two real observations and make the file look cleaner than
 * it is; keeping them and naming them in the caption is the same choice `PoolChartCard` makes for
 * a short window.
 */
import { formatNumber } from "../../../../../core/format/usd.js";
import { intervalAxisLabel, timeTicks } from "../../../components/charts/time-ticks.js";
import { findGaps } from "../../research/candle-observations.js";
import type { AreaChartProps } from "../../../components/charts/AreaChart.js";
import type { Candle } from "../../../../../core/types/candle.js";

const DAY_SECONDS = 86_400;
const HOURS_PER_DAY = 24;

/** One UTC day the hourly series touched, and how many of its hours it carries. */
type ObservedDay = {
  readonly start: number;
  readonly rows: number;
};

export type CoverageTrend = {
  /** The chart's props, ready for `AreaChart`. */
  readonly chart: AreaChartProps;
  /** How many hourly rows the series holds. */
  readonly observed: number;
  /** How many hours the first-to-newest span covers, inclusive of both ends. */
  readonly spanHours: number;
  /** How many of those hours the file does not carry. */
  readonly missing: number;
  /** The days the window only partly covers, as `YYYY-MM-DD`, in reading order. */
  readonly partialDays: readonly string[];
};

/**
 * The trend, or `null` when the series cannot be drawn as one.
 *
 * `null` for fewer than two recorded days: a single point has no direction, and a one-point line
 * would claim "nothing changed" about a window the file barely touches.
 */
export function coverageTrend(candles: readonly Candle[]): CoverageTrend | null {
  const days = observedDays(candles);
  if (days.length < 2) return null;

  const first = candles[0]?.[0];
  const last = candles[candles.length - 1]?.[0];
  if (first === undefined || last === undefined) return null;

  const spanHours = Math.round((last - first) / 3_600) + 1;
  const missing = findGaps(candles).reduce((total, gap) => total + gap.missingHours, 0);

  return {
    chart: chartOf(days),
    observed: candles.length,
    spanHours,
    missing,
    partialDays: partialDaysOf(days),
  };
}

/**
 * The rows per UTC day, as a plain series.
 *
 * The KPI card for the hourly series draws this as its sparkline, because it is the one shape the
 * file really has: a reader seeing 1,000 rows can tell at a glance whether they are spread evenly
 * across 48 days or piled into a few. The same function feeds the trend chart, so the card and the
 * chart cannot disagree about the days.
 */
export function rowsPerDay(candles: readonly Candle[]): readonly number[] {
  return observedDays(candles).map((day) => day.rows);
}

/** The rows per UTC day, in order. */
function observedDays(candles: readonly Candle[]): readonly ObservedDay[] {
  const counts = new Map<number, number>();

  for (const candle of candles) {
    const start = Math.floor(candle[0] / DAY_SECONDS) * DAY_SECONDS;
    counts.set(start, (counts.get(start) ?? 0) + 1);
  }

  return [...counts.entries()]
    .sort((left, right) => left[0] - right[0])
    .map(([start, rows]) => ({ start, rows }));
}

function chartOf(days: readonly ObservedDay[]): AreaChartProps {
  return {
    series: [
      {
        key: "observed",
        label: "Hours observed",
        tone: 1,
        points: days.map((day) => ({ x: day.start, y: day.rows })),
      },
    ],
    xTicks: timeTicks(
      days.map((day) => day.start),
      "day",
    ),
    formatY: (value) => formatNumber(value, 0),
    yAxisLabel: `hours observed (of ${String(HOURS_PER_DAY)})`,
    xAxisLabel: intervalAxisLabel("day"),
    summary: summaryOf(days),
  };
}

/**
 * The caption, which is also the chart's accessible name.
 *
 * It carries three things in one visible sentence: what is plotted, the two partial days by date,
 * and the refusal of the design's target band. The partial days are named because a reader who saw
 * a short bar at either end would otherwise read a recording that starts mid-day as a day the
 * source failed to fill; the refusal is here because the design draws a dashed 95% band and this
 * chart draws none, and an absent band with no sentence beside it is a hole.
 */
function summaryOf(days: readonly ObservedDay[]): string {
  const first = days[0];
  const last = days[days.length - 1];
  if (first === undefined || last === undefined) return "Hours observed per UTC day.";

  const partial = partialDaysOf(days);
  const note =
    partial.length === 0 ? "" : ` ${partial.join(" and ")} ${partial.length === 1 ? "is" : "are"} partial.`;

  return (
    `Hourly rows per UTC day across ${String(days.length)} recorded days, ` +
    `${dateOf(first.start)} to ${dateOf(last.start)}. A full day holds ` +
    `${String(HOURS_PER_DAY)} rows.${note} No target band is drawn: Ambang has no coverage target, ` +
    "because a coverage score would need a denominator nobody measured."
  );
}

/** The days the window only partly covers: the first unless it starts at 00:00, the last likewise. */
function partialDaysOf(days: readonly ObservedDay[]): readonly string[] {
  const partial: string[] = [];
  const first = days[0];
  const last = days[days.length - 1];

  if (first !== undefined && first.rows < HOURS_PER_DAY) partial.push(dateOf(first.start));
  if (last !== undefined && last.rows < HOURS_PER_DAY && last.start !== first?.start) {
    partial.push(dateOf(last.start));
  }

  return partial;
}

function dateOf(ts: number): string {
  return new Date(ts * 1000).toISOString().slice(0, 10);
}
