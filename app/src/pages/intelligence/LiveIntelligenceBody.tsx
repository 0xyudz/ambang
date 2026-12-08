/**
 * Intelligence page body for live market data.
 *
 * ## Why this is separate from IntelligenceBody
 *
 * Live pools show only two panels (Trading Hours and Data Coverage) and cannot
 * access analysis doors or exit/basis scans. The page structure is simpler and
 * the data flow is entirely different — no committed snapshots, no position
 * state, only live market readings.
 */
import { ViewToggle } from "../../components/ViewToggle.js";
import { LiveIntelligencePanels } from "./LiveIntelligencePanels.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";
import type { ViewMode } from "../../components/ViewToggle.js";

export function LiveIntelligenceBody({
  record,
  pool,
  mode,
  onChange,
}: {
  readonly record: MarketPoolRecord;
  readonly pool: string | null;
  readonly mode: ViewMode;
  readonly onChange: (next: ViewMode) => void;
}) {
  return (
    <section className="section-page intelligence-page intelligence-page--live">
      <LiveIntelligenceHead record={record} pool={pool} />
      <div className="intelligence-controls">
        <ViewToggle mode={mode} onChange={onChange} label="Detail level" />
      </div>
      <div className="intelligence-body">
        <LiveIntelligencePanels input={{ record, detail: mode === "advanced" ? "evidence" : "verdict", mode }} />
      </div>
      <LiveIntelligenceFootnote />
      <div className="ui-page-nav">
        <a href="#/discover">Back to Discover</a>
      </div>
    </section>
  );
}

function LiveIntelligenceHead({ record, pool }: { readonly record: MarketPoolRecord; readonly pool: string | null }) {
  return (
    <header className="ui-page-head intelligence-head">
      <h1 className="ui-page-title">Intelligence: Live Market Data</h1>
      {pool !== null && (
        <p className="ui-page-head__pool mono" title={pool}>
          {pool}
        </p>
      )}
      <p className="ui-page-head__lede">
        Live market readings are not committed to the catalogue. This page shows current trading
        hours and data freshness. For historical analysis, exit routes, and simulation, a pool
        must be recorded in <code>data/</code>.
      </p>
      <div className="intelligence-head__status">
        <p className="intelligence-head__capability">Data unavailable for simulation</p>
        <p className="intelligence-head__date num">
          {record.provenance[0]?.retrievedAt?.split("T")[0] ?? "unknown"}
        </p>
      </div>
    </header>
  );
}

function LiveIntelligenceFootnote() {
  return (
    <div className="intelligence-footnote">
      <h2>What is not shown for live pools</h2>
      <ul>
        <li>
          <strong>Exit routes.</strong> Exit scans require a committed snapshot and are not performed on
          live readings.
        </li>
        <li>
          <strong>Wrapper basis.</strong> Basis scans require a committed snapshot and are not performed
          on live readings.
        </li>
        <li>
          <strong>Analysis doors.</strong> Comparison runs require committed snapshots with historical
          depth. Live data does not support simulation or comparison analysis.
        </li>
      </ul>
      <p>
        To add this pool to the recorded catalogue, run <code>npm run record</code>.
      </p>
    </div>
  );
}
