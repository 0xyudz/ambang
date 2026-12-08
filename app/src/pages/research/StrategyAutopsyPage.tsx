/**
 * Strategy Autopsy — research workspace for analyzing LP strategy assumptions.
 *
 * Shows what a strategy assumes, how assumptions affect outcomes, and what
 * evidence supports or challenges them.
 *
 * For authorized pools: displays simulation results.
 * For research-only pools: explains assumptions and limitations qualitatively.
 */

import { useMemo, useState } from "react";
import { Loading } from "../../components/Loading.js";
import { useDiscover } from "../discover/useDiscover.js";
import { analyzeStrategy, extractAssumptions } from "./useStrategyAutopsy.js";
import type { DiscoverRow } from "../discover/discover-rows.js";

export function StrategyAutopsyPage({ onBack }: { readonly onBack: () => void }) {
  const { rows } = useDiscover();
  const [selectedPool, setSelectedPool] = useState<DiscoverRow | null>(null);

  const analysis = useMemo(() => {
    if (!selectedPool) return null;
    // In a full implementation, would load simulation here
    // For now, qualitative analysis only
    return analyzeStrategy(selectedPool, null);
  }, [selectedPool]);

  return (
    <section className="section-page research-workspace">
      <header className="ui-page-head">
        <p className="ui-eyebrow">Strategy Autopsy</p>
        <h1 className="ui-page-head__title">Analyze LP Strategy Assumptions</h1>
        <p className="ui-page-head__lede">
          Inspect strategy assumptions, range sensitivity, and supporting evidence.
          This is analytical research, not investment advice.
        </p>
      </header>

      {/* Pool selector */}
      <div className="research-pool-selector">
        <label className="ui-field">
          <span>Select a pool</span>
          <select
            className="ui-select"
            value={selectedPool?.entry.pool ?? ""}
            onChange={(e) => {
              const pool = rows.find((r) => r.entry.pool === e.target.value);
              setSelectedPool(pool ?? null);
            }}
          >
            <option value="">— Choose a pool —</option>
            {rows.map((row) => (
              <option key={row.entry.pool} value={row.entry.pool}>
                {row.entry.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Pool selected: show analysis */}
      {selectedPool && analysis ? (
        <StrategyAnalysisView row={selectedPool} analysis={analysis} />
      ) : null}

      {/* No pool selected */}
      {!selectedPool ? (
        <p className="ui-hint">Select a pool to begin strategy analysis.</p>
      ) : null}

      <div className="research-actions">
        <button className="ui-button ui-button--quiet" type="button" onClick={onBack}>
          ← Back to Research
        </button>
      </div>
    </section>
  );
}

function StrategyAnalysisView({
  row,
  analysis,
}: {
  readonly row: DiscoverRow;
  readonly analysis: any;
}) {
  if (!analysis.authorized) {
    return (
      <div className="research-strategy-analysis">
        <section className="research-panel">
          <h2 className="research-panel__title">Authorization Status</h2>
          <p className="ui-hint ui-hint--warning">{analysis.reason}</p>
          <p className="ui-hint ui-hint--muted">
            This pool cannot be simulated, so Strategy Autopsy shows qualitative analysis only.
            The assumptions below are typical LP strategy choices; numerical simulation results
            are not available.
          </p>
        </section>

        <StrategyAssumptionsPanel assumptions={analysis.assumptions} />
        <RangeSensitivityPanel sensitivities={analysis.sensitivities} />
        <StrategyLimitationsPanel />
      </div>
    );
  }

  // Authorized pool
  return (
    <div className="research-strategy-analysis">
      <p className="ui-hint">
        This pool is authorized for simulation. Full strategy analysis and sensitivity
        calculations are available in the Planner.
      </p>
      <StrategyAssumptionsPanel assumptions={analysis.assumptions} />
      <RangeSensitivityPanel sensitivities={analysis.sensitivities} />
      <StrategyLimitationsPanel />
    </div>
  );
}

function StrategyAssumptionsPanel({ assumptions }: { readonly assumptions: any }) {
  if (!assumptions) return null;

  return (
    <section className="research-panel">
      <h2 className="research-panel__title">Strategy Assumptions</h2>
      <div className="research-assumptions-grid">
        <div className="research-assumption">
          <span className="research-assumption__label">Pool</span>
          <span className="research-assumption__value">{assumptions.poolName}</span>
        </div>
        <div className="research-assumption">
          <span className="research-assumption__label">Token Pair</span>
          <span className="research-assumption__value">{assumptions.tokens.join(" / ")}</span>
        </div>
        <div className="research-assumption">
          <span className="research-assumption__label">Mechanism</span>
          <span className="research-assumption__value">
            {assumptions.mechanism ?? "Unknown (research only)"}
          </span>
        </div>
        <div className="research-assumption">
          <span className="research-assumption__label">Position Size</span>
          <span className="research-assumption__value">{assumptions.positionSize}</span>
        </div>
        <div className="research-assumption">
          <span className="research-assumption__label">Range Width</span>
          <span className="research-assumption__value">{assumptions.rangeWidth}</span>
        </div>
        <div className="research-assumption">
          <span className="research-assumption__label">Fee Assumption</span>
          <span className="research-assumption__value">{assumptions.feeAssumption}</span>
        </div>
        <div className="research-assumption">
          <span className="research-assumption__label">Entry Price</span>
          <span className="research-assumption__value">${assumptions.entryPrice.toFixed(6)}</span>
        </div>
        <div className="research-assumption">
          <span className="research-assumption__label">Current Price</span>
          <span className="research-assumption__value">${assumptions.currentPrice.toFixed(6)}</span>
        </div>
        <div className="research-assumption">
          <span className="research-assumption__label">Price Change</span>
          <span className="research-assumption__value">{assumptions.priceDistance}</span>
        </div>
      </div>
    </section>
  );
}

function RangeSensitivityPanel({ sensitivities }: { readonly sensitivities: any[] }) {
  return (
    <section className="research-panel">
      <h2 className="research-panel__title">Range Trade-offs</h2>
      <p className="ui-hint">
        LP strategy effectiveness depends heavily on range width. These scenarios explain the
        trade-offs; numerical results are available only for authorized pools.
      </p>
      <div className="research-sensitivity-grid">
        {sensitivities.map((scenario) => (
          <div key={scenario.widthPct} className="research-scenario">
            <h3 className="research-scenario__name">{scenario.name}</h3>
            <p className="research-scenario__description">{scenario.description}</p>
            <p className="research-scenario__explanation">{scenario.explanation}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function StrategyLimitationsPanel() {
  return (
    <section className="research-panel">
      <h2 className="research-panel__title">Important Limitations</h2>
      <ul className="research-limitations-list">
        <li>Strategy Autopsy is analytical research, not investment advice.</li>
        <li>
          Historical analysis shows past behavior; it does not predict future LP returns.
        </li>
        <li>
          Market volatility, fee structure, and mechanism design all affect strategy performance.
        </li>
        <li>
          Authorized simulation results are available only for committed pools with valid evidence.
        </li>
        <li>
          Research-only pools show qualitative analysis only; numerical simulation is unavailable.
        </li>
        <li>
          Pool creation date, fee assumptions, and mechanism classification are independent of
          market data.
        </li>
      </ul>
    </section>
  );
}
