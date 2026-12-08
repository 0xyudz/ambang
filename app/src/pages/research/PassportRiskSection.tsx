/**
 * Pool Risk Observations Section — evidence-backed observations about pool risks.
 */
import type { DiscoverRow } from "../discover/discover-rows.js";

export function PassportRiskSection({ catalogue }: { readonly catalogue: DiscoverRow | null }) {
  if (!catalogue) {
    return (
      <section className="passport-section">
        <h2 className="passport-section__title">Risk Observations</h2>
        <p className="passport-section__hint">
          Risk observations require a committed pool record. This pool exists in live market
          data only, so detailed risk analysis is not available.
        </p>
      </section>
    );
  }

  return (
    <section className="passport-section">
      <h2 className="passport-section__title">Risk Observations</h2>

      <div className="passport-observations">
        <article className="passport-observation">
          <h3 className="passport-observation__title">Mechanism Classification</h3>
          <p className="passport-observation__content">
            {catalogue.mechanism.state === "determined" ? (
              <>
                This pool operates as a <strong>{catalogue.mechanism.value}</strong> market
                maker. The engine supports simulation on CLMM and CP mechanisms. If this pool
                uses DLMM or another unsupported mechanism, simulation is not available.
              </>
            ) : (
              <>
                The mechanism for this pool could not be determined from available data. This
                means simulation cannot be authorized without manual evidence collection.
              </>
            )}
          </p>
        </article>

        <article className="passport-observation">
          <h3 className="passport-observation__title">Exit Dependency Scan</h3>
          <p className="passport-observation__content">
            {catalogue.coverage.exit ? (
              <>
                An exit-dependency scan has been recorded for this pool. This scan identifies
                which tokens cannot be withdrawn and which wrap other tokens, helping you
                understand the actual asset exposure of a position.
              </>
            ) : (
              <>
                No exit-dependency scan has been recorded. This means the token wrapping
                structure is unknown, which could affect your understanding of position risk.
              </>
            )}
          </p>
        </article>

        <article className="passport-observation">
          <h3 className="passport-observation__title">Wrapper Basis Scan</h3>
          <p className="passport-observation__content">
            {catalogue.coverage.basis ? (
              <>
                A wrapper-basis scan has been recorded. This identifies which wrapped tokens
                are supported and their basis cost, helping you understand the actual cost of
                maintaining exposure through wrappers.
              </>
            ) : (
              <>
                No wrapper-basis scan has been recorded. This means the cost of maintaining
                positions through wrapped tokens is unknown.
              </>
            )}
          </p>
        </article>

        <article className="passport-observation">
          <h3 className="passport-observation__title">Capability Status</h3>
          <p className="passport-observation__content">
            {catalogue.capability.state === "simulation" ? (
              <>
                This pool can be simulated. It has committed evidence supporting
                mechanism classification and position analysis.
              </>
            ) : catalogue.capability.state === "research" ? (
              <>
                This pool is marked as Research Only. Simulation is not available because
                required evidence (mechanism classification or authorization records) is
                missing or incomplete.
              </>
            ) : (
              <>
                This pool's capability is unknown. See the commitment record for details.
              </>
            )}
          </p>
        </article>
      </div>

      <p className="passport-section__hint">
        These observations are based on committed evidence. They do not constitute a risk
        rating or recommendation. Each observation names exactly what is known and what
        remains unknown.
      </p>
    </section>
  );
}
