/**
 * Cross-Venue Intelligence — research workspace for pool comparison.
 *
 * Users select a token pair, inspect all matching pools across venues,
 * and understand which metrics are genuinely comparable and which are not.
 *
 * This is analytical comparison, not investment recommendation.
 */

import { useMemo } from "react";
import { Loading } from "../../components/Loading.js";
import { useCrossVenueIntelligence } from "./useCrossVenueIntelligence.js";
import type { TokenPair, PairOption } from "./useCrossVenueIntelligence.js";

export function CrossVenueIntelligencePage({ onBack }: { readonly onBack: () => void }) {
  const intelligence = useCrossVenueIntelligence();

  return (
    <section className="section-page research-workspace">
      <header className="ui-page-head">
        <p className="ui-eyebrow">Cross-Venue Intelligence</p>
        <h1 className="ui-page-head__title">Compare Pools Across Venues</h1>
        <p className="ui-page-head__lede">
          Select a token pair to see all available pools and compare metrics across
          different venues. Each metric shows whether comparison is valid, partial, or
          unavailable.
        </p>
      </header>

      {/* Idle: show pair selector */}
      {intelligence.state.status === "idle" ? (
        <Loading>Analyzing available pairs…</Loading>
      ) : null}

      {/* Selecting: show pair list */}
      {intelligence.state.status === "selecting" ? (
        <PairSelector
          pairs={intelligence.state.pairs}
          onSelect={intelligence.selectPair}
        />
      ) : null}

      {/* Loading: show progress */}
      {intelligence.state.status === "loading" ? (
        <Loading>Loading market data for {intelligence.state.pair.base}/{intelligence.state.pair.quote}…</Loading>
      ) : null}

      {/* Ready: show comparison */}
      {intelligence.state.status === "ready" ? (
        <ComparisonView
          pair={intelligence.state.pair}
          pools={intelligence.state.pools}
          matchCount={intelligence.state.matchCount}
          onSelectNewPair={() => intelligence.selectPair(intelligence.state.pair)}
        />
      ) : null}

      {/* Error: show message */}
      {intelligence.state.status === "error" ? (
        <p className="ui-empty ui-empty--error" role="alert">
          {intelligence.state.error}
        </p>
      ) : null}

      <div className="research-actions">
        <button className="ui-button ui-button--quiet" type="button" onClick={onBack}>
          ← Back to Research
        </button>
      </div>
    </section>
  );
}

function PairSelector({
  pairs,
  onSelect,
}: {
  readonly pairs: readonly PairOption[];
  readonly onSelect: (pair: TokenPair) => void;
}) {
  if (pairs.length === 0) {
    return (
      <p className="ui-empty">
        No multi-token pools found in the committed catalogue. Cross-venue comparison
        requires pools that specify both base and quote tokens.
      </p>
    );
  }

  return (
    <div className="research-pair-selector">
      <p className="ui-hint">
        Found {pairs.length} token pair{pairs.length === 1 ? "" : "s"} in the catalogue.
        Select one to view all available pools.
      </p>
      <div className="research-pair-grid">
        {pairs.map((pair) => (
          <button
            key={`${pair.base}/${pair.quote}`}
            className="research-pair-card"
            type="button"
            onClick={() => onSelect({ base: pair.base, quote: pair.quote })}
          >
            <span className="research-pair-card__title">
              {pair.base} / {pair.quote}
            </span>
            <span className="research-pair-card__count">{pair.count} pool{pair.count === 1 ? "" : "s"}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ComparisonView({
  pair,
  pools,
  matchCount,
  onSelectNewPair,
}: {
  readonly pair: TokenPair;
  readonly pools: any[];
  readonly matchCount: number;
  readonly onSelectNewPair: () => void;
}) {
  if (pools.length === 0) {
    return (
      <p className="ui-empty">
        No pools found for {pair.base}/{pair.quote}. Try a different pair.
      </p>
    );
  }

  if (pools.length === 1) {
    return (
      <div className="research-single-pool">
        <p className="ui-hint ui-hint--muted">
          Only one pool matches {pair.base}/{pair.quote}. Cross-venue comparison requires
          at least two pools on different venues to be meaningful.
        </p>
        <PoolComparisonTable pools={pools} pair={pair} />
      </div>
    );
  }

  return (
    <div className="research-comparison-view">
      <p className="ui-hint">
        Showing {matchCount} pool{matchCount === 1 ? "" : "s"} matching {pair.base}/{pair.quote}.
        Comparability is marked for each metric.
      </p>
      <PoolComparisonTable pools={pools} pair={pair} />
    </div>
  );
}

function PoolComparisonTable({
  pools,
  pair,
}: {
  readonly pools: any[];
  readonly pair: TokenPair;
}) {
  const metricKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const pool of pools) {
      Object.keys(pool.metrics).forEach((k) => keys.add(k));
    }
    return Array.from(keys);
  }, [pools]);

  return (
    <div className="research-table-container">
      <table className="research-table research-table--comparison">
        <thead>
          <tr>
            <th>Venue / DEX</th>
            <th>Mechanism</th>
            {metricKeys.map((key) => (
              <th key={key}>{pools[0]?.metrics[key]?.label ?? key}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {pools.map((pool) => (
            <tr key={pool.poolAddress}>
              <td className="research-table__cell--venue">{pool.dexName}</td>
              <td className="research-table__cell--mechanism">
                {pool.mechanism ?? "Unknown"}
              </td>
              {metricKeys.map((key) => {
                const metric = pool.metrics[key];
                if (!metric) return <td key={key}>—</td>;

                const comparabilityClass =
                  metric.comparability === "comparable"
                    ? "research-metric--comparable"
                    : metric.comparability === "partial"
                      ? "research-metric--partial"
                      : "research-metric--unavailable";

                return (
                  <td
                    key={key}
                    className={`research-metric ${comparabilityClass}`}
                    title={metric.reason ?? ""}
                  >
                    <span className="research-metric__value">{metric.value}</span>
                    {metric.reason ? (
                      <span className="research-metric__note">
                        {metric.comparability === "comparable" ? "✓" : "⚠"}
                      </span>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="research-comparison-legend">
        <h3>Comparability Legend</h3>
        <ul>
          <li>
            <span className="research-metric--comparable">✓ Comparable</span> — Both sources
            provide data; direct comparison is valid.
          </li>
          <li>
            <span className="research-metric--partial">⚠ Partial</span> — Data from one source
            only, or observation windows differ.
          </li>
          <li>
            <span className="research-metric--unavailable">× Unavailable</span> — Data not
            available from either source.
          </li>
        </ul>
      </div>

      <div className="research-comparison-notes">
        <h3>Important</h3>
        <ul>
          <li>This comparison is analytical, not investment advice.</li>
          <li>Venue and mechanism differ materially across pools; direct comparison is limited.</li>
          <li>Market data never authorizes simulation or trading decisions.</li>
          <li>Pool creation date, fee structure, and mechanism affect all metrics.</li>
          <li>Fresh data is timestamped; stale data is flagged explicitly.</li>
        </ul>
      </div>
    </div>
  );
}
