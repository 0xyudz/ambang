/**
 * Historical Trades display — observed trade activity.
 *
 * Trades are what the bridge returned for the recent window. Buy/sell counts are
 * shown only from the classification the source actually provided; an absent
 * volume or price is shown as a dash with its reason, never as zero.
 */

import { useMemo } from "react";
import type { MarketTrade } from "../../../core/types/market-data.js";

/** One observed or absent value, rendered honestly. */
function show(part: { present: boolean; value?: string; reason?: string }, formatter: (v: string) => string): string {
  if (part.present && part.value !== undefined) return formatter(part.value);
  return "—";
}

export function HistoricalTradesPanel({
  trades,
  reason,
}: {
  readonly trades: readonly MarketTrade[] | null;
  readonly reason: string | null;
}) {
  const recent = useMemo(() => {
    if (!trades) return null;
    // Newest first, capped for readability.
    return [...trades].reverse().slice(0, 50);
  }, [trades]);

  const classification = useMemo(() => {
    if (!trades || trades.length === 0) return null;
    let buys = 0;
    let sells = 0;
    let other = 0;
    for (const trade of trades) {
      const kind = trade.kind.toLowerCase();
      if (kind.includes("buy")) buys += 1;
      else if (kind.includes("sell")) sells += 1;
      else other += 1;
    }
    const anomalous = trades.filter((t) => t.isAnomalous).length;
    return { buys, sells, other, anomalous, total: trades.length };
  }, [trades]);

  if (!trades || trades.length === 0) {
    return (
      <section className="research-panel">
        <h2 className="research-panel__title">Recent trades</h2>
        <p className="ui-hint">
          {reason ?? "No trades were returned for the recent window."}
        </p>
      </section>
    );
  }

  return (
    <section className="research-panel">
      <h2 className="research-panel__title">Recent trades</h2>

      {classification ? (
        <div className="research-stats">
          <div className="research-stat">
            <span className="research-stat__label">Trades observed</span>
            <span className="research-stat__value">{classification.total.toLocaleString()}</span>
          </div>
          <div className="research-stat">
            <span className="research-stat__label">Buys (from source kind)</span>
            <span className="research-stat__value">{classification.buys.toLocaleString()}</span>
          </div>
          <div className="research-stat">
            <span className="research-stat__label">Sells (from source kind)</span>
            <span className="research-stat__value">{classification.sells.toLocaleString()}</span>
          </div>
          {classification.anomalous > 0 ? (
            <div className="research-stat">
              <span className="research-stat__label">Flagged anomalous</span>
              <span className="research-stat__value research-stat__value--warning">
                {classification.anomalous.toLocaleString()}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      <p className="ui-hint ui-hint--muted">
        Showing {recent?.length ?? 0} most recent of {trades.length} observed trades.
      </p>

      <table className="research-table">
        <thead>
          <tr>
            <th>Time (UTC)</th>
            <th>Kind</th>
            <th>Price (USD)</th>
            <th>Volume (USD)</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {recent?.map((trade, idx) => (
            <tr key={idx} className={trade.isAnomalous ? "research-table__row--anomalous" : ""}>
              <td className="research-table__cell--monospace">
                {trade.blockTimestamp.replace("T", " ").slice(0, 19)}
              </td>
              <td>{trade.kind}</td>
              <td>{show(trade.priceFromUsd, (v) => `$${Number(v).toPrecision(6)}`)}</td>
              <td>
                {show(trade.volumeUsd, (v) =>
                  `$${Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 })}`,
                )}
              </td>
              <td>
                {trade.isAnomalous ? (
                  <span className="research-badge research-badge--warning">Anomalous</span>
                ) : (
                  <span className="research-badge research-badge--normal">Normal</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
