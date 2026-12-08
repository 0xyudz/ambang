/**
 * Historical Market Analysis — research workspace.
 *
 * A user opens this from Research for a chosen pool, picks one of the ranges the
 * bridge can genuinely satisfy, and reads real OHLCV, volume, trade activity,
 * and coverage. Nothing here is fabricated and no range implies more than the
 * API returned.
 */

import { useEffect, useState } from "react";
import { Loading } from "../../components/Loading.js";
import { useDiscover } from "../discover/useDiscover.js";
import { useHistoricalMarketData, SUPPORTED_RANGES } from "./useHistoricalMarketData.js";
import { HistoricalOhlcvPanel } from "./HistoricalOhlcvPanel.js";
import { HistoricalVolumePanel } from "./HistoricalVolumePanel.js";
import { HistoricalTradesPanel } from "./HistoricalTradesPanel.js";
import { HistoricalCoveragePanel } from "./HistoricalCoveragePanel.js";
import type { TimeRange } from "./useHistoricalMarketData.js";

export function HistoricalMarketAnalysisPage({
  poolAddress,
  onBack,
}: {
  readonly poolAddress: string;
  readonly onBack: () => void;
}) {
  const { rows } = useDiscover();
  const [selectedRange, setSelectedRange] = useState<TimeRange>(SUPPORTED_RANGES[1]!);

  const pool = rows.find((row) => row.entry.pool === poolAddress);
  const historical = useHistoricalMarketData(poolAddress);
  const { fetch } = historical;

  useEffect(() => {
    fetch(selectedRange);
  }, [fetch, selectedRange]);

  if (!pool) {
    return (
      <section className="section-page">
        <header className="ui-page-head">
          <p className="ui-eyebrow">Historical Market Analysis</p>
          <h1 className="ui-page-head__title">Pool Not Found</h1>
          <p className="ui-page-head__lede">
            This pool is not in the committed catalogue, so there is no identity to
            analyse.
          </p>
        </header>
        <p>
          <button className="ui-button ui-button--quiet" type="button" onClick={onBack}>
            ← Back to Research
          </button>
        </p>
      </section>
    );
  }

  return (
    <section className="section-page research-workspace">
      <header className="ui-page-head">
        <p className="ui-eyebrow">Historical Market Analysis</p>
        <h1 className="ui-page-head__title">{pool.entry.name}</h1>
        <p className="ui-page-head__lede">
          Observed price, volume, and trade activity for this pool. Derived figures
          are labelled as derived; anything the source did not return is shown as a
          gap, not as zero.
        </p>
      </header>

      <div className="research-time-selector">
        <label className="ui-field">
          <span>Time range</span>
          <select
            className="ui-select"
            value={selectedRange.hours}
            onChange={(event) => {
              const next = SUPPORTED_RANGES.find((range) => range.hours === Number(event.target.value));
              if (next) setSelectedRange(next);
            }}
          >
            {SUPPORTED_RANGES.map((range) => (
              <option key={range.hours} value={range.hours}>
                {range.name}
              </option>
            ))}
          </select>
        </label>
        <p className="ui-hint ui-hint--muted">
          The bridge returns roughly the last 48 hours of hourly candles and the last
          few hours of trades. Ranges are slices of that window.
        </p>
      </div>

      {historical.state.status === "loading" ? (
        <Loading>Loading observed market data…</Loading>
      ) : null}

      {historical.state.status === "error" ? (
        <p className="ui-empty ui-empty--error" role="alert">
          Could not load market data: {historical.state.error}
        </p>
      ) : null}

      {historical.state.status === "ready" ? (
        <div className="research-analysis-grid">
          <HistoricalCoveragePanel
            range={historical.state.range}
            oldestTs={historical.state.oldestTs}
            newestTs={historical.state.newestTs}
            ohlcvReason={historical.state.ohlcvReason}
            tradesReason={historical.state.tradesReason}
            freshnessAgeMs={historical.state.freshnessAgeMs}
            freshnessStatus={historical.state.freshnessStatus}
            completenessStatus={historical.state.completenessStatus}
            completenessReason={historical.state.completenessReason}
            origin={historical.state.origin}
          />

          <HistoricalOhlcvPanel
            ohlcv={historical.state.ohlcv}
            reason={historical.state.ohlcvReason}
          />

          <HistoricalVolumePanel
            ohlcv={historical.state.ohlcv}
            reason={historical.state.ohlcvReason}
          />

          <HistoricalTradesPanel
            trades={historical.state.trades}
            reason={historical.state.tradesReason}
          />
        </div>
      ) : null}

      <div className="research-actions">
        <button className="ui-button ui-button--quiet" type="button" onClick={onBack}>
          ← Back to Research
        </button>
      </div>
    </section>
  );
}
