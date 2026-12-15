/**
 * Historical Trades display — observed trade activity.
 *
 * Trades are what the bridge returned for the recent window. Buy/sell counts are shown only
 * from the classification the source actually provided; an absent volume or price is shown
 * as a dash with its reason, never as zero.
 *
 * ## Why an absent price or volume is a dash and not a blank
 *
 * `show()` returns `—` for both "the source did not report it" and "the value is missing",
 * which is right, but the reason has to reach the reader: the panel says once, in prose, what
 * a dash means. A dash in a column with no explanation is a value the reader has to guess at.
 *
 * ## Why the anomaly badge carries text as well as tone
 *
 * §6.6: colour is always the second cue. An anomalous trade was already marked by an amber
 * badge, but the row itself carried only a background tint, so a reader who cannot separate
 * the two tones lost the distinction entirely. The badge's word `Anomalous` is the first cue;
 * the row tint is the second.
 *
 * ## Why the counts are computed in `trade-observations.ts`
 *
 * The classification is arithmetic over the source's own `kind` strings, and it is the
 * figure a reader checks. Held in a `useMemo` it could not be asserted; as a pure function it
 * can, and the panel becomes a render of values it was handed.
 */
import type { MarketTrade } from "../../../../core/types/market-data.js";
import { ScrollableTable } from "../../components/ScrollableTable.js";
import { classifyTrades, recentTrades, RECENT_TRADE_LIMIT } from "./trade-observations.js";
import type { TradeClassification } from "./trade-observations.js";

/** One observed or absent value, rendered honestly. */
function show(
  part: { present: boolean; value?: string },
  formatter: (v: string) => string,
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

export function HistoricalTradesPanel({
  trades,
  reason,
}: {
  readonly trades: readonly MarketTrade[] | null;
  readonly reason: string | null;
}) {
  if (!trades || trades.length === 0) {
    return (
      <section className="research-panel">
        <h2 className="research-panel__title">Recent trades</h2>
        <p className="ui-hint">{reason ?? "No trades were returned for the recent window."}</p>
      </section>
    );
  }

  const classification = classifyTrades(trades);
  const recent = recentTrades(trades);

  return (
    <section className="research-panel">
      <h2 className="research-panel__title">Recent trades</h2>

      <TradeStats classification={classification} />
      <TradeTableNote shown={recent.length} total={trades.length} />
      <TradeTable trades={recent} />
    </section>
  );
}

/** The counts, each labelled with where it came from. */
function TradeStats({ classification }: { readonly classification: TradeClassification }) {
  return (
    <div className="research-stats">
      <Stat label="Trades observed" value={classification.total} />
      <Stat label="Buys (from source kind)" value={classification.buys} />
      <Stat label="Sells (from source kind)" value={classification.sells} />
      {classification.other > 0 ? (
        <Stat label="Unclassified (source kind)" value={classification.other} />
      ) : null}
      {classification.anomalous > 0 ? (
        <div className="research-stat">
          <span className="research-stat__label">Flagged anomalous</span>
          <span className="research-stat__value research-stat__value--warning">
            {classification.anomalous.toLocaleString()}
          </span>
        </div>
      ) : null}
    </div>
  );
}

function Stat({ label, value }: { readonly label: string; readonly value: number }) {
  return (
    <div className="research-stat">
      <span className="research-stat__label">{label}</span>
      <span className="research-stat__value">{value.toLocaleString()}</span>
    </div>
  );
}

/**
 * The sentence that states the cap and defines the dash.
 *
 * Both facts belong above the table: a reader who has scrolled into it cannot see how many
 * trades were withheld, and a dash without a definition is a value they have to guess at.
 */
function TradeTableNote({ shown, total }: { readonly shown: number; readonly total: number }) {
  return (
    <p className="ui-hint ui-hint--muted">
      Showing {shown} most recent of {total} observed trades
      {total > RECENT_TRADE_LIMIT ? ` (the table is capped at ${RECENT_TRADE_LIMIT})` : ""}. A
      dash means the source did not report that value for that trade; it is not a zero.
    </p>
  );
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
