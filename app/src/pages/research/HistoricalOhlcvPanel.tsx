/**
 * Historical OHLCV display — observed price series.
 *
 * Shows the hourly candles the bridge returned, with derived statistics
 * (average, range, volatility) computed only from present candles. Derived
 * numbers are labelled as derived.
 */

import { useMemo } from "react";
import type { Candle } from "../../../core/types/candle.js";

function formatTs(ts: number): string {
  return new Date(ts * 1000).toISOString().replace("T", " ").slice(0, 16);
}

export function HistoricalOhlcvPanel({
  ohlcv,
  reason,
}: {
  readonly ohlcv: readonly Candle[] | null;
  readonly reason: string | null;
}) {
  const stats = useMemo(() => {
    if (!ohlcv || ohlcv.length === 0) return null;

    const closes = ohlcv.map((c) => c[4]);
    const minClose = Math.min(...closes);
    const maxClose = Math.max(...closes);
    const avgClose = closes.reduce((a, b) => a + b, 0) / closes.length;

    // Volatility of simple period returns, only where there are >= 2 candles.
    let volatility: number | null = null;
    if (closes.length >= 2) {
      const returns = closes.slice(1).map((c, i) => (c - closes[i]!) / closes[i]!);
      const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
      const variance = returns.reduce((a, r) => a + (r - avgReturn) ** 2, 0) / returns.length;
      volatility = Math.sqrt(variance);
    }

    return { count: ohlcv.length, minClose, maxClose, avgClose, volatility };
  }, [ohlcv]);

  if (!ohlcv || ohlcv.length === 0) {
    return (
      <section className="research-panel">
        <h2 className="research-panel__title">Price history (OHLCV)</h2>
        <p className="ui-hint">
          {reason ?? "No OHLCV candles were returned for this range."}
        </p>
      </section>
    );
  }

  return (
    <section className="research-panel">
      <h2 className="research-panel__title">Price history (OHLCV)</h2>

      {stats ? (
        <div className="research-stats">
          <div className="research-stat">
            <span className="research-stat__label">Candles (observed)</span>
            <span className="research-stat__value">{stats.count}</span>
          </div>
          <div className="research-stat">
            <span className="research-stat__label">Average close (derived)</span>
            <span className="research-stat__value">${stats.avgClose.toPrecision(6)}</span>
          </div>
          <div className="research-stat">
            <span className="research-stat__label">Low / high close (observed)</span>
            <span className="research-stat__value">
              ${stats.minClose.toPrecision(6)} – ${stats.maxClose.toPrecision(6)}
            </span>
          </div>
          {stats.volatility !== null ? (
            <div className="research-stat">
              <span className="research-stat__label">Return volatility (derived)</span>
              <span className="research-stat__value">
                {(stats.volatility * 100).toFixed(2)}%
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      <table className="research-table">
        <thead>
          <tr>
            <th>Time (UTC)</th>
            <th>Open</th>
            <th>High</th>
            <th>Low</th>
            <th>Close</th>
            <th>Volume (USD)</th>
          </tr>
        </thead>
        <tbody>
          {ohlcv.map((candle, idx) => {
            const [ts, open, high, low, close, volume] = candle;
            return (
              <tr key={idx}>
                <td className="research-table__cell--monospace">{formatTs(ts)}</td>
                <td>${open.toPrecision(6)}</td>
                <td>${high.toPrecision(6)}</td>
                <td>${low.toPrecision(6)}</td>
                <td>${close.toPrecision(6)}</td>
                <td>{volume.toLocaleString("en-US", { maximumFractionDigits: 0 })}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
