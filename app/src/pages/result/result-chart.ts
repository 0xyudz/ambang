/**
 * The performance chart on the result card, built from the engine's own per-candle rows.
 *
 * ## Why these two series, and not the two the mockup draws
 *
 * The mockup plots "Your Position" against "Market": two *values* over time, one of which needs
 * the counterfactual at every candle. `Summary.netVsHodlUsd` states that counterfactual once, at
 * the end of the window — the engine does not emit it per row, and reconstructing it here would
 * be a second implementation of `holdValue` that could disagree with the headline by the time the
 * reader compared them.
 *
 * What the engine does emit per row is `cumulativeFeeMid` and `valueUsd`, and their difference is
 * the running result. So the chart draws the two quantities the position's outcome is actually
 * made of: **fee income accumulated** and **impermanent loss accumulated**. Both start at zero
 * at the entry candle, both are USD, and where the loss line crosses the fee line is precisely
 * `breakEvenDay` — so the picture and the figure above it are the same claim.
 *
 * ## Why the IL series is `sizeUsd − valueUsd`
 *
 * `DailyRow.valueUsd` is `sizeUsd × (1 + ilPct)` — the position's own worth at that close. Its
 * shortfall from the size is the loss, and subtracting two values the engine already computed is
 * exact. Re-deriving it as `sizeUsd × |ilPct|` would be a second arithmetic path to the same
 * number, and the two would round differently in the last digit.
 *
 * ## Why nothing is drawn from one row
 *
 * A single candle is not a trend, and `AreaChart` refuses it. This module returns `null` in that
 * case so the caller can print the reason rather than an empty frame.
 */
import { formatUsd, formatUsdCompact } from "../../../../core/format/usd.js";
import { intervalAxisLabel, timeTicks } from "../../components/charts/time-ticks.js";
import type { AreaChartProps, AreaSeries } from "../../components/charts/AreaChart.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";

/**
 * The chart's props, or `null` when the run has no series to draw.
 *
 * `null` is not an error: a run over a one-candle window is legitimate, and the caller states
 * that in words rather than showing axes with nothing between them.
 */
export function performanceChart(output: SimulateOutput): AreaChartProps | null {
  const rows = output.series;
  if (rows.length < 2) return null;

  const size = output.summary.sizeUsd;
  const fee: AreaSeries = {
    key: "fee",
    label: "Fee income, accumulated",
    tone: 1,
    points: rows.map((row) => ({ x: row.t, y: row.cumulativeFeeMid })),
  };
  const loss: AreaSeries = {
    key: "il",
    label: "Impermanent loss, accumulated",
    tone: 2,
    points: rows.map((row) => ({ x: row.t, y: size - row.valueUsd })),
  };

  return {
    series: [fee, loss],
    xTicks: timeTicks(
      rows.map((row) => row.t),
      output.summary.interval,
    ),
    formatY: formatUsdCompact,
    yAxisLabel: "USD, cumulative",
    xAxisLabel: intervalAxisLabel(output.summary.interval),
    summary: summaryOf(output),
  };
}

/**
 * The chart's caption, which is also its accessible name.
 *
 * It states the two series, the direction of the comparison, and the fact that both accumulate —
 * a reader who took the lines for daily values would read the crossing point as a day on which
 * fees exceeded losses, rather than as the day the running total caught up.
 */
function summaryOf(output: SimulateOutput): string {
  const { summary } = output;
  const span =
    summary.interval === "hour"
      ? `${String(summary.daysSimulated)} hourly candles`
      : `${String(summary.daysSimulated)} daily candles`;

  return (
    `Fee income and impermanent loss, both accumulated across ${span}. ` +
    `By the last candle the position had earned ${formatUsd(summary.fee.mid)} in fee and ` +
    `lost ${formatUsd(Math.abs(summary.ilUsd))} to impermanent loss.`
  );
}
