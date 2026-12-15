/**
 * The sentences the Historical Market Analysis bands print, worded once each.
 *
 * ## Why the copy lives apart from the arithmetic
 *
 * The same total appears in the KPI row, the findings column, the volume panel and the summary
 * paragraph. When the sentence that names it is written beside the sum, the two drift: one panel
 * says "47 observed hours" while another says "47 candles", and a reader comparing them cannot
 * tell whether they describe the same measurement. So every sentence a reader reads twice is a
 * function here, and the callers that need it import it rather than rewording it.
 *
 * ## Why the gap rule is stated in three places at once
 *
 * The chart caption, the table footnote and the summary paragraph each have to say that a missing
 * hour is a gap and not a zero, because each is read on its own. Stating it once would leave two
 * of the three surfaces implying that the series they draw is complete. So it is stated three
 * times — but in one wording, from `gapNotice`, so the three cannot describe two different rules.
 *
 * ## Why the window paragraph refuses the forecast reading
 *
 * The page is called "market analysis" and its largest picture is a price line, so the reading a
 * reader is most likely to take is that the line continues. The paragraph's last sentence says it
 * does not. Everything before that sentence is a figure printed elsewhere on the page, so the
 * paragraph cannot disagree with the numbers above it.
 */
import { formatPct } from "../../../../core/format/pct.js";
import { formatNumber, formatUsdCompact, formatUsdPrice } from "../../../../core/format/usd.js";
import { stampOf, volumeTotals } from "./hist-facts.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { CandleStats } from "./candle-observations.js";

/**
 * The window, in one paragraph, for the summary card.
 *
 * It names the two ends, the number of observed hours, the missing count and the traded total.
 */
export function windowSentence(
  candles: readonly Candle[],
  stats: CandleStats,
  rangeName: string,
): string {
  const totals = volumeTotals(candles);
  const first = candles[0];
  const last = candles[candles.length - 1];

  if (first === undefined || last === undefined || totals === null) {
    return "The response carried no candle, so there is no window to describe.";
  }

  const missing =
    stats.missingHours === 0
      ? "Every hour in the window carries a candle."
      : `${String(stats.missingHours)} hour${stats.missingHours === 1 ? "" : "s"} in the window ` +
        "carry no observation, so the totals cover the hours that were recorded and no others.";

  return (
    `${rangeName} covers ${stampOf(first[0])} to ${stampOf(last[0])}, ` +
    `${formatNumber(stats.count, 0)} observed hourly candles trading ` +
    `${formatUsdCompact(totals.total)} in total. ${missing} This is a description of recorded ` +
    "market behaviour, not a forecast of returns."
  );
}

/**
 * The gap sentence, worded once.
 *
 * The OHLCV table's footnote and the summary card's own note both state the rule, and a reader
 * who saw two different wordings would reasonably wonder whether they described two different
 * rules.
 */
export function gapNotice(stats: CandleStats): string | null {
  if (stats.missingHours === 0) return null;

  const plural = stats.missingHours === 1 ? "" : "s";
  const verb = stats.missingHours === 1 ? "carries" : "carry";
  const gaps = stats.gaps.length;

  return (
    `${String(stats.missingHours)} hour${plural} in this window ${verb} no observation, across ` +
    `${String(gaps)} gap${gaps === 1 ? "" : "s"}. Missing hours are shown as gaps, never as zero, ` +
    "and no value is interpolated across them."
  );
}

/** The chart's caption, which is also its accessible name. */
export function priceSummary(stats: CandleStats): string {
  const hours = stats.count === 1 ? "hour" : "hours";

  return (
    `Close price for ${formatNumber(stats.count, 0)} observed ${hours}, ` +
    `from ${formatUsdPrice(stats.minClose)} to ${formatUsdPrice(stats.maxClose)}. ` +
    "Each unbroken stretch is drawn as its own line, so a stretch with no observation has no " +
    "line through it. The bars behind it are traded volume on its own scale, not a price."
  );
}

/** The volatility figure and the basis it was computed over. */
export type VolatilityReading = {
  /** The standard deviation as a percentage, or `null` when no return could be formed. */
  readonly value: string | null;
  readonly basis: string;
};

/**
 * The one-hour return volatility, with how many returns it was computed from.
 *
 * The basis travels with the figure because `0.00%` over two returns and the same figure over
 * forty are different findings, and the number alone cannot tell them apart.
 */
export function volatilityReading(stats: CandleStats): VolatilityReading {
  if (stats.volatility === null) {
    return {
      value: null,
      basis: "A one-hour return needs two candles exactly one hour apart, and this window has none.",
    };
  }

  const returns = stats.returnsUsed;
  return {
    value: formatPct(stats.volatility, 2),
    basis:
      `Standard deviation of ${formatNumber(returns, 0)} one-hour ` +
      `return${returns === 1 ? "" : "s"}. Not annualised, and not a forecast.`,
  };
}
