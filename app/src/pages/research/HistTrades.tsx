/**
 * The trade tape, as counts a reader compares and rows they can open.
 *
 * ## Why this is not `HistoricalTradesPanel`
 *
 * That panel is a full card with its own heading and a `.research-stats` strip, which is right on
 * the live-history page where it is one of four sibling panels. Here the tape sits *inside* the
 * volume card, under the candle totals it must not be added to — a card inside a card would demote
 * it to a second-tier surface and read as a separate measurement of the same thing.
 *
 * ## Why the counts are a `FactList` and the rows are behind a disclosure
 *
 * Up to fifty rows of five columns would dominate a page whose subject is a price window, and the
 * counts above them are what a reader actually compares. The summary states the cap and the dash
 * rule, so a reader who never opens it still learns how many trades were withheld and what a dash
 * means.
 *
 * ## Why an absent tape is a sentence and not an empty table
 *
 * `reason` is the source's own sentence, passed straight through: "the plan does not include this"
 * and "the pool did not trade" are different findings and only one is about the pool. The panel
 * never invents a reason, and it never renders a table with no rows.
 */
import { FactList } from "./HistPanel.js";
import { ScrollableTable } from "../../components/ScrollableTable.js";
import { classifyTrades, recentTrades, RECENT_TRADE_LIMIT } from "./trade-observations.js";
import type { MarketTrade } from "../../../../core/types/market-data.js";

export function TradePanel({
  trades,
  reason,
}: {
  readonly trades: readonly MarketTrade[] | null;
  readonly reason: string | null;
}) {
  if (trades === null || trades.length === 0) {
    return (
      <p className="ui-hint ui-hint--muted">
        {reason ?? "No trades were returned for the recent window."}
      </p>
    );
  }

  const classification = classifyTrades(trades);
  const recent = recentTrades(trades);

  return (
    <div className="hist-tape__trades">
      <h3 className="hist-tape__subhead">Trade tape, recent window</h3>

      <FactList facts={tapeFacts(classification)} />

      <details className="hist-tape__more">
        <summary>
          Show {recent.length} of {trades.length} observed trades
          {trades.length > RECENT_TRADE_LIMIT ? ` (capped at ${RECENT_TRADE_LIMIT})` : ""}
        </summary>

        <p className="ui-hint ui-hint--muted">
          Newest first. A dash means the source did not report that value for that trade; it is
          not a zero. This tape covers a few hours, so its counts are not comparable with the
          candle totals above.
        </p>

        <TradeTable trades={recent} />
      </details>
    </div>
  );
}

/**
 * The counts, with the source's own `kind` vocabulary named.
 *
 * `Unclassified` and `Flagged anomalous` appear only when they are non-zero: a row reading `0`
 * would say the source classified everything, which is a claim the count cannot support.
 */
function tapeFacts(classification: ReturnType<typeof classifyTrades>) {
  const facts = [
    { label: "Trades observed", value: classification.total.toLocaleString() },
    { label: "Buys (source kind)", value: classification.buys.toLocaleString() },
    { label: "Sells (source kind)", value: classification.sells.toLocaleString() },
  ];

  if (classification.other > 0) {
    facts.push({ label: "Unclassified", value: classification.other.toLocaleString() });
  }
  if (classification.anomalous > 0) {
    facts.push({ label: "Flagged anomalous", value: classification.anomalous.toLocaleString() });
  }

  return facts;
}

/** The observed trades, newest first. */
function TradeTable({ trades }: { readonly trades: readonly MarketTrade[] }) {
  return (
    <ScrollableTable label="Observed recent trades" className="research-table-container">
      <table className="research-table">
        <caption>
          Recent observed trades — {trades.length} shown, newest first
        </caption>
        <thead>
          <tr>
            <th scope="col">Time (UTC)</th>
            <th scope="col">Kind</th>
            <th scope="col">Price (USD)</th>
            <th scope="col">Volume (USD)</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {trades.map((trade, index) => (
            <TradeRow key={`${trade.blockTimestamp}-${String(index)}`} trade={trade} />
          ))}
        </tbody>
      </table>
    </ScrollableTable>
  );
}

/** One trade. The row tint follows the badge; it never replaces it. */
function TradeRow({ trade }: { readonly trade: MarketTrade }) {
  return (
    <tr className={trade.isAnomalous ? "research-table__row--anomalous" : ""}>
      <td className="research-table__cell--monospace">
        {trade.blockTimestamp.replace("T", " ").slice(0, 19)}
      </td>
      <td>{trade.kind}</td>
      <td>{show(trade.priceFromUsd, formatPrice)}</td>
      <td>{show(trade.volumeUsd, formatVolume)}</td>
      <td>
        <span
          className={
            trade.isAnomalous
              ? "research-badge research-badge--warning"
              : "research-badge research-badge--normal"
          }
        >
          {trade.isAnomalous ? "Anomalous" : "Normal"}
        </span>
      </td>
    </tr>
  );
}

/** One observed or absent value, rendered honestly. */
function show(
  part: { present: boolean; value?: string },
  formatter: (value: string) => string,
): string {
  if (part.present && part.value !== undefined) return formatter(part.value);
  return "—";
}

/** A price at six significant figures. */
function formatPrice(value: string): string {
  return `$${Number(value).toPrecision(6)}`;
}

/** A USD amount, grouped, to the cent. */
function formatVolume(value: string): string {
  return `$${Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}
