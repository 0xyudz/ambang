/**
 * The four headline figures for one observed window, from the candles alone.
 *
 * ## Why these four and not the design's four
 *
 * The design leads with Total Volume, Avg Daily Volume, Total Trades and Avg Hold Time, each with
 * a sparkline and a signed percentage against a previous period. Three of those cannot be printed
 * here:
 *
 *   - **Avg Hold Time** is not derivable from candles or from a trade tape that carries no
 *     position lifecycle. Nothing in this build observes how long a position was held.
 *   - **The signed percentage** needs a previous period measured the same way. The bridge returns
 *     one window, and this page can only slice it — so a comparison against "the previous 90 days"
 *     would compare against candles the response never carried.
 *   - **Total Trades** is real but comes from a *different* window than the candles (a few hours
 *     against ~48), so putting it in a row with candle totals would invite adding them up.
 *
 * So the row prints the four measurements that come from one array: what the window traded, what
 * the newest bucket traded, how far the price moved, and how many hours are actually present. Each
 * carries its own scope sentence, and each has a real series behind its sparkline.
 *
 * ## Why the scope sentences are one line each
 *
 * They were three lines, and the card was 150px against the design's 100px. The rule each one
 * states — a gap is not a zero, a bucket is not a day, a change spans its gaps — is stated in full
 * in the bands below, where the figure it qualifies is drawn. The card states the scope and stops.
 *
 * ## Why `spark` is `<Sparkline>` and not a `points` array
 *
 * `Kpi` takes a node so the component owns no chart and a caller with no series passes nothing.
 * These four callers all have one, and `Sparkline` renders nothing at all under two points — so a
 * one-candle window produces a card with no glyph rather than a flat line claiming "unchanged".
 */
import { formatNumber, formatUsdCompact, formatUsdPrice } from "../../../../core/format/usd.js";
import { Sparkline } from "../../components/charts/Sparkline.js";
import { Icon } from "../../components/Icon.js";
import { closeChange, closePoints, signedPct, volumePoints, volumeTotals } from "./hist-facts.js";
import type { Kpi } from "../../components/Kpi.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { CandleStats } from "./candle-observations.js";

export type HistKpiInput = {
  readonly candles: readonly Candle[];
  readonly stats: CandleStats | null;
  /** The range the data on screen was cut with, named in every card's scope sentence. */
  readonly rangeName: string;
};

export function histKpis(input: HistKpiInput): readonly Kpi[] {
  return [volumeCard(input), newestCard(input), changeCard(input), observedCard(input)];
}

/** The range's short name, for a scope sentence in a 200px card. */
function shortRange(rangeName: string): string {
  return rangeName.toLowerCase().replace("last ", "");
}

/**
 * What the whole window traded.
 *
 * `formatUsdCompact` because the figure is a chart-axis-sized total in a 200px card, and the exact
 * amount is printed in the volume panel below — where a reader who wants the cents can find them.
 */
function volumeCard({ candles, rangeName }: HistKpiInput): Kpi {
  const totals = volumeTotals(candles);

  return {
    icon: <Icon name="chart" />,
    label: "Volume traded",
    value: totals === null ? null : formatUsdCompact(totals.total),
    absent: "The response carried no candle, so nothing was summed.",
    note:
      totals === null
        ? `No candle was returned for ${shortRange(rangeName)}.`
        : `Summed over ${formatNumber(totals.count, 0)} observed candles.`,
    spark: <Sparkline points={volumePoints(candles)} />,
  };
}

/**
 * The newest observed bucket's own volume.
 *
 * Kept separate from the total because the two answer different questions and a reader comparing
 * pools needs the second: a quiet window with one busy hour has a large total and a small newest
 * candle.
 */
function newestCard({ candles, rangeName }: HistKpiInput): Kpi {
  const newest = candles.at(-1);

  return {
    icon: <Icon name="clock" />,
    label: "Newest candle",
    value: newest === undefined ? null : formatUsdCompact(newest[5]),
    absent: "The response carried no candle, so there is no newest bucket.",
    note:
      newest === undefined
        ? `Nothing was returned for ${shortRange(rangeName)}.`
        : "One recorded hour. Not a 24h figure, and not liquidity.",
    spark: <Sparkline points={volumePoints(candles)} />,
  };
}

/**
 * The move from the window's first observed close to its last.
 *
 * The first and last close are both named in the note, because a percentage alone hides how large
 * the move was in dollars — `+42.7%` from `$120` is a different finding from `+42.7%` from `$180`.
 */
function changeCard({ candles, rangeName }: HistKpiInput): Kpi {
  const change = closeChange(candles);

  return {
    icon: <Icon name="percent" />,
    label: "Close change",
    value: change === null ? null : signedPct(change.fraction, 1),
    absent: "A change needs two closes to measure between, and this window has fewer.",
    note:
      change === null
        ? `Nothing was returned for ${shortRange(rangeName)}.`
        : `${formatUsdPrice(change.first)} to ${formatUsdPrice(change.last)}.`,
    spark: <Sparkline points={closePoints(candles)} />,
  };
}

/**
 * How many hourly buckets are actually present, and how many are missing.
 *
 * A count of candles and not of the hours the range asked for: the two differ whenever the source
 * skipped an hour, and reporting the requested span as "observed" is the substitution this whole
 * module exists to prevent.
 */
function observedCard({ stats, rangeName }: HistKpiInput): Kpi {
  if (stats === null) {
    return {
      icon: <Icon name="layers" />,
      label: "Observed hours",
      value: null,
      absent: "The response carried no candle, so nothing was observed.",
      note: `Nothing was returned for ${shortRange(rangeName)}.`,
    };
  }

  const missing = stats.missingHours;
  return {
    icon: <Icon name="layers" />,
    label: "Observed hours",
    value: formatNumber(stats.count, 0),
    note:
      missing === 0
        ? "Every hour of the range carries a candle."
        : `${formatNumber(missing, 0)} hour${missing === 1 ? "" : "s"} carry no observation.`,
  };
}
