/**
 * Pool Limitations Section — unresolved questions, missing evidence, unsupported mechanisms.
 */
import type { MarketPoolRecord } from "../../state/market-data.js";
import type { DiscoverRow } from "../discover/discover-rows.js";

export function PassportLimitationsSection({
  catalogue,
  market,
  poolAddress,
}: {
  readonly catalogue: DiscoverRow | null;
  readonly market: MarketPoolRecord | null;
  readonly poolAddress: string;
}) {
  const limitations: string[] = [];

  if (!catalogue) {
    limitations.push(
      "This pool exists only in live market data and is not in the committed catalogue. Its historical behavior and mechanism are unknown.",
    );
  } else {
    if (!catalogue.coverage.exit) {
      limitations.push(
        "No exit-dependency scan has been recorded. Token wrapping structure is unknown.",
      );
    }
    if (!catalogue.coverage.basis) {
      limitations.push(
        "No wrapper-basis scan has been recorded. Wrapped-token costs are unknown.",
      );
    }
    if (catalogue.mechanism.state !== "determined") {
      limitations.push(
        "Pool mechanism could not be determined. Simulation is not available without manual evidence.",
      );
    }
  }

  if (market && market.completeness.status === "incomplete") {
    limitations.push(
      `Market search results are incomplete. The API returned ${market.completeness.pages} page(s) but may not have returned all available pools. ${market.completeness.reason ? `Reason: ${market.completeness.reason}` : ""}`,
    );
  }

  if (!market) {
    limitations.push(
      "Live market data could not be loaded. Historical prices, volumes, and liquidity observations are unavailable.",
    );
  }

  if (catalogue && catalogue.capability.state === "research") {
    limitations.push(
      "This pool is marked as Research Only. Simulation and position planning are not available.",
    );
  }

  return (
    <section className="passport-section">
      <h2 className="passport-section__title">Limitations and Unresolved Questions</h2>

      {limitations.length === 0 ? (
        <p className="passport-section__hint">
          This pool has complete evidence coverage. All available observations have been
          recorded.
        </p>
      ) : (
        <>
          <ul className="passport-limitations">
            {limitations.map((limitation, idx) => (
              <li key={idx} className="passport-limitation">
                {limitation}
              </li>
            ))}
          </ul>

          <p className="passport-section__hint">
            Missing evidence is not a negative judgment of the pool. It means the questions
            above remain unanswered and cannot be resolved without additional recorded scans or
            protocol documentation.
          </p>
        </>
      )}

      <div className="passport-next-steps">
        <h3 className="passport-next-steps__title">What you can do</h3>
        <ul className="passport-next-steps__list">
          <li>
            <strong>Use this pool for research:</strong> Even without simulation, you can
            investigate the pool's market behavior and historical coverage.
          </li>
          <li>
            <strong>Request evidence collection:</strong> If the pool's mechanism is unknown,
            additional scans can be recorded to authorize simulation.
          </li>
          <li>
            <strong>Check the committed catalogue:</strong> More pools are added regularly. A
            new scan might address a limitation listed here.
          </li>
        </ul>
      </div>
    </section>
  );
}
