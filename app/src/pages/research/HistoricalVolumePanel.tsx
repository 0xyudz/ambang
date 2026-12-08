/**
 * Historical Volume display — observed trading volume from OHLCV candles.
 *
 * Volume comes from the same candles as price; totals and averages are labelled
 * as derived. Trade *counts* live in the trades panel, not here, because the
 * bridge returns candles and trades as separate windows of different lengths.
 */

import { useMemo } from "react";
import type { Candle } from "../../../core/types/candle.js";

export function HistoricalVolumePanel({
  ohlcv,
  reason,
}: {
  readonly ohlcv: readonly Candle[] | null;
  readonly reason: string | null;
}) {
  const stats = useMemo(() => {
    if (!ohlcv || ohlcv.length === 0) return null;

    const volumes = ohlcv.map((c) => c[5]);
    const total = volumes.reduce((a, b) => a + b, 0);
    const average = total / volumes.length;
    const max = Math.max(...volumes);
    const min = Math.min(...volumes);

    return { total, average, max, min, count: ohlcv.length };
  }, [ohlcv]);

  if (!ohlcv || ohlcv.length === 0) {
    return (
      <section className="research-panel">
        <h2 className="research-panel__title">Volume</h2>
        <p className="ui-hint">
          {reason ?? "No volume data was returned for this range."}
        </p>
      </section>
    );
  }

  return (
    <section className="research-panel">
      <h2 className="research-panel__title">Volume</h2>

      {stats ? (
        <div className="research-stats">
          <div className="research-stat">
            <span className="research-stat__label">Total volume (derived)</span>
            <span className="research-stat__value">
              ${stats.total.toLocaleString("en-US", { maximumFractionDigits: 0 })}
            </span>
          </div>
          <div className="research-stat">
            <span className="research-stat__label">Avg per candle (derived)</span>
            <span className="research-stat__value">
              ${stats.average.toLocaleString("en-US", { maximumFractionDigits: 0 })}
            </span>
          </div>
          <div className="research-stat">
            <span className="research-stat__label">Max candle (observed)</span>
            <span className="research-stat__value">
              ${stats.max.toLocaleString("en-US", { maximumFractionDigits: 0 })}
            </span>
          </div>
          <div className="research-stat">
            <span className="research-stat__label">Min candle (observed)</span>
            <span className="research-stat__value">
              ${stats.min.toLocaleString("en-US", { maximumFractionDigits: 0 })}
            </span>
          </div>
        </div>
      ) : null}
    </section>
  );
}
