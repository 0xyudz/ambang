/**
 * The three findings the chart band prints beside the price line.
 *
 * ## Why these three and not the design's three
 *
 * The design's column says "Uptrend Continues", "Growing Liquidity", "Higher Activity", each with
 * a percentage against the previous period. Every one of those needs a *second* window measured
 * the same way, and this page has one: the response carried a single span, and slicing it in two
 * would compare 45 hours against 45 hours while calling it a period-over-period change.
 *
 * What the window does support is three statements about itself: how far the price moved, which
 * hour carried the most trade, and how much of the window is actually present. Each is a sentence
 * with the number inside it, and none of them compares this window to anything it does not hold.
 *
 * ## Why the list is never empty
 *
 * A card with no rows would read as "nothing to report", which is a claim about the pool. The
 * third row is always present because the observed-hour count always exists once there is one
 * candle, and it is worded for both the complete and the gappy case.
 */
import { formatPct } from "../../../../core/format/pct.js";
import { formatNumber, formatUsdCompact, formatUsdPrice } from "../../../../core/format/usd.js";
import { gapNotice } from "./hist-copy.js";
import { closeChange, signedPct, stampOf, volumeTotals } from "./hist-facts.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { CandleStats } from "./candle-observations.js";

/** One line of the "key findings" column: a bold claim and the measurement behind it. */
export type Finding = {
  readonly key: string;
  readonly title: string;
  readonly text: string;
};

/** The three findings, in the order a reader asks the questions. */
export function findingsFor(candles: readonly Candle[], stats: CandleStats): readonly Finding[] {
  return [moveFinding(candles), busiestFinding(candles), presenceFinding(stats)];
}

/** How far the close moved, and between which two observed prices. */
function moveFinding(candles: readonly Candle[]): Finding {
  const change = closeChange(candles);

  if (change === null) {
    return {
      key: "move",
      title: "No move to measure",
      text: "A change needs two closes to measure between, and this window carries fewer than two.",
    };
  }

  return {
    key: "move",
    title: `Close ${signedPct(change.fraction, 1)} across the window`,
    text:
      `From ${formatUsdPrice(change.first)} at the first observed hour to ` +
      `${formatUsdPrice(change.last)} at the last. Hours with no candle are spanned, not filled.`,
  };
}

/** Which single hour carried the most trade, and how much of the window's total that was. */
function busiestFinding(candles: readonly Candle[]): Finding {
  const totals = volumeTotals(candles);

  if (totals === null || totals.total <= 0) {
    return {
      key: "busiest",
      title: "No traded volume recorded",
      text: "Every candle in this window reports zero traded volume, so no hour was the busiest.",
    };
  }

  const share = totals.max / totals.total;
  return {
    key: "busiest",
    title: `Busiest hour: ${stampOf(totals.busiestTs)}`,
    text:
      `${formatUsdCompact(totals.max)} traded in that one hour, ${formatPct(share, 1)} of the ` +
      `${formatUsdCompact(totals.total)} this window recorded.`,
  };
}

/** How many hours the window actually carries, and how many it does not. */
function presenceFinding(stats: CandleStats): Finding {
  const notice = gapNotice(stats);

  if (notice === null) {
    return {
      key: "presence",
      title: `${formatNumber(stats.count, 0)} hours observed, none missing`,
      text: "Every bucket the window covers carries a candle, so no hour in the picture is a gap.",
    };
  }

  return {
    key: "presence",
    title: `${formatNumber(stats.missingHours, 0)} hours missing from the window`,
    text: notice,
  };
}
