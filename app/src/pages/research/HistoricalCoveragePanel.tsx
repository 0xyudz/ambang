/**
 * Historical Coverage display — what data actually exists, and its provenance.
 *
 * States the true observed window, the freshness of the read, the completeness
 * verdict the bridge attached, and the origin. It never claims coverage the data
 * does not have.
 */

import type { TimeRange } from "./useHistoricalMarketData.js";

function formatTs(ts: number | null): string {
  if (ts === null) return "—";
  return new Date(ts * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

function ageLabel(ageMs: number | null): string {
  if (ageMs === null) return "unknown";
  const minutes = Math.round(ageMs / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return `${hours} h ago`;
}

export function HistoricalCoveragePanel({
  range,
  oldestTs,
  newestTs,
  ohlcvReason,
  tradesReason,
  freshnessAgeMs,
  freshnessStatus,
  completenessStatus,
  completenessReason,
  origin,
}: {
  readonly range: TimeRange;
  readonly oldestTs: number | null;
  readonly newestTs: number | null;
  readonly ohlcvReason: string | null;
  readonly tradesReason: string | null;
  readonly freshnessAgeMs: number | null;
  readonly freshnessStatus: string;
  readonly completenessStatus: string;
  readonly completenessReason: string | null;
  readonly origin: string;
}) {
  const observedHours =
    oldestTs !== null && newestTs !== null
      ? Math.max(1, Math.round((newestTs - oldestTs) / 3600) + 1)
      : null;

  const expectedHours = range.hours;
  const coveragePct =
    observedHours !== null ? Math.round((Math.min(observedHours, expectedHours) / expectedHours) * 100) : 0;

  return (
    <section className="research-panel research-panel--coverage">
      <h2 className="research-panel__title">Data coverage &amp; provenance</h2>

      <div className="research-coverage-status">
        <div className="research-coverage-item">
          <span className="research-coverage-item__label">Requested range</span>
          <span className="research-coverage-item__value">{range.name}</span>
        </div>

        <div className="research-coverage-item">
          <span className="research-coverage-item__label">Observed window</span>
          <span className="research-coverage-item__value">
            {oldestTs !== null && newestTs !== null
              ? `${formatTs(oldestTs)} → ${formatTs(newestTs)}`
              : "No candles returned"}
          </span>
        </div>

        <div className="research-coverage-item">
          <span className="research-coverage-item__label">Coverage of requested range</span>
          <span
            className={`research-coverage-item__value ${
              coveragePct >= 100
                ? "research-coverage-item__value--complete"
                : "research-coverage-item__value--partial"
            }`}
          >
            {observedHours !== null
              ? `${observedHours} of ~${expectedHours} hours (${coveragePct}%)`
              : "—"}
          </span>
        </div>

        <div className="research-coverage-item">
          <span className="research-coverage-item__label">Data origin</span>
          <span className="research-coverage-item__value">{origin}</span>
        </div>

        <div className="research-coverage-item">
          <span className="research-coverage-item__label">Freshness</span>
          <span className="research-coverage-item__value">
            {freshnessStatus} ({ageLabel(freshnessAgeMs)})
          </span>
        </div>

        <div className="research-coverage-item">
          <span className="research-coverage-item__label">Completeness</span>
          <span
            className={`research-coverage-item__value ${
              completenessStatus === "complete"
                ? "research-coverage-item__value--complete"
                : "research-coverage-item__value--partial"
            }`}
          >
            {completenessStatus}
          </span>
        </div>

        {completenessReason ? (
          <div className="research-coverage-issue">
            <span className="research-coverage-issue__icon">⚠</span>
            <span className="research-coverage-issue__text">{completenessReason}</span>
          </div>
        ) : null}

        {ohlcvReason ? (
          <div className="research-coverage-issue">
            <span className="research-coverage-issue__icon">⚠</span>
            <span className="research-coverage-issue__text">OHLCV: {ohlcvReason}</span>
          </div>
        ) : null}

        {tradesReason ? (
          <div className="research-coverage-issue">
            <span className="research-coverage-issue__icon">⚠</span>
            <span className="research-coverage-issue__text">Trades: {tradesReason}</span>
          </div>
        ) : null}
      </div>

      <div className="research-coverage-notes">
        <h3 className="research-coverage-notes__title">What this does and does not prove</h3>
        <ul className="research-coverage-notes__list">
          <li>Candles are hourly OHLCV from CoinGecko's onchain pool endpoint.</li>
          <li>The bridge returns roughly the last 48 hours; longer ranges are not available in this build.</li>
          <li>Missing candles mean no observation for that hour — not zero volume.</li>
          <li>This is a description of past market behaviour, not a forecast of LP returns.</li>
          <li>Market data never authorises simulation; pool authorisation is unchanged.</li>
        </ul>
      </div>
    </section>
  );
}
