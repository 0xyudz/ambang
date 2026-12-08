/**
 * Pool Coverage Section — available scans, freshness, and data gaps.
 */
import type { MarketPoolRecord } from "../../state/market-data.js";
import type { DiscoverRow } from "../discover/discover-rows.js";

export function PassportCoverageSection({
  catalogue,
  market,
  marketError,
}: {
  readonly catalogue: DiscoverRow | null;
  readonly market: MarketPoolRecord | null;
  readonly marketError: string | null;
}) {
  return (
    <section className="passport-section">
      <h2 className="passport-section__title">Data Coverage</h2>

      <dl className="passport-fields">
        <dt className="passport-fields__term">Exit Scan</dt>
        <dd className="passport-fields__value">
          {catalogue?.coverage.exit ? (
            <span className="ui-status ui-status--present">Available</span>
          ) : (
            <span className="ui-status ui-status--absent">Not recorded</span>
          )}
        </dd>

        <dt className="passport-fields__term">Basis Scan</dt>
        <dd className="passport-fields__value">
          {catalogue?.coverage.basis ? (
            <span className="ui-status ui-status--present">Available</span>
          ) : (
            <span className="ui-status ui-status--absent">Not recorded</span>
          )}
        </dd>

        <dt className="passport-fields__term">Market Data</dt>
        <dd className="passport-fields__value">
          {market ? (
            <>
              <span className="ui-status ui-status--present">Available</span>
              <div className="passport-freshness">
                <p>
                  <strong>Freshness:</strong> {market.freshness.status}
                  {market.freshness.ageMs !== null
                    ? ` (${Math.round(market.freshness.ageMs / 1000 / 60)} minutes old)`
                    : ""}
                </p>
                {market.freshness.reason && (
                  <p>
                    <strong>Note:</strong> {market.freshness.reason}
                  </p>
                )}
              </div>
            </>
          ) : marketError ? (
            <>
              <span className="ui-status ui-status--absent">Error</span>
              <p className="passport-error">{marketError}</p>
            </>
          ) : (
            <span className="ui-status ui-status--absent">Unavailable</span>
          )}
        </dd>

        <dt className="passport-fields__term">Completeness</dt>
        <dd className="passport-fields__value">
          {market && (
            <div className="passport-completeness">
              <p>
                <strong>Status:</strong> {market.completeness.status}
              </p>
              {market.completeness.reason && (
                <p>
                  <strong>Reason:</strong> {market.completeness.reason}
                </p>
              )}
              <p>
                <strong>Pages fetched:</strong> {market.completeness.pages}
              </p>
            </div>
          )}
        </dd>
      </dl>

      <p className="passport-section__hint">
        Exit and basis scans are recorded once and do not update. Market data is current
        but may be incomplete — the market data source returns incomplete results without
        indicating how many total results exist.
      </p>
    </section>
  );
}
