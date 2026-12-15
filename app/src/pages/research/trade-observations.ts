/**
 * What a set of observed trades contains, as values.
 *
 * ## Why the classification is a value and not a `useMemo`
 *
 * "How many of these trades were buys" is arithmetic over the source's own `kind` string,
 * and arithmetic that only exists inside a hook cannot be asserted. The panel is rendered
 * from hand-built trades in the test suite, so the rule has to be callable directly.
 *
 * ## Why an unclassified trade is counted, not dropped
 *
 * The source's `kind` is a string and this product does not own its vocabulary. A trade
 * whose kind says neither buy nor sell is still a trade that happened, so it is counted in
 * `other` and the panel prints that count. Filtering it out would make the three figures sum
 * to less than the total, and a reader checking the arithmetic would find a discrepancy the
 * panel never explains.
 */
import type { MarketTrade } from "../../../../core/types/market-data.js";

/** How many trades the table shows. The panel states this cap rather than implying it. */
export const RECENT_TRADE_LIMIT = 50;

/** The counts a trades panel prints, all read from the source's own fields. */
export type TradeClassification = {
  readonly total: number;
  readonly buys: number;
  readonly sells: number;
  readonly other: number;
  readonly anomalous: number;
};

/** Classify one trade's kind. Unknown kinds are `other`, never silently a buy. */
function kindOf(trade: MarketTrade): "buy" | "sell" | "other" {
  const kind = trade.kind.toLowerCase();
  if (kind.includes("buy")) return "buy";
  if (kind.includes("sell")) return "sell";
  return "other";
}

/** Every count the panel prints, over the trades the source returned. */
export function classifyTrades(trades: readonly MarketTrade[]): TradeClassification {
  let buys = 0;
  let sells = 0;
  let other = 0;

  for (const trade of trades) {
    const kind = kindOf(trade);
    if (kind === "buy") buys += 1;
    else if (kind === "sell") sells += 1;
    else other += 1;
  }

  return {
    total: trades.length,
    buys,
    sells,
    other,
    anomalous: trades.filter((trade) => trade.isAnomalous).length,
  };
}

/**
 * The most recent trades, newest first, capped.
 *
 * The source returns trades oldest-first, so the slice has to reverse before it caps:
 * taking the first fifty and reversing would show the *oldest* fifty as though they were the
 * most recent.
 */
export function recentTrades(trades: readonly MarketTrade[]): readonly MarketTrade[] {
  return [...trades].reverse().slice(0, RECENT_TRADE_LIMIT);
}
