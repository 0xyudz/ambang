/**
 * Pool Risk Passport View — unified research experience for a single pool.
 */
import { PassportCoverageSection } from "./PassportCoverageSection.js";
import { PassportIdentitySection } from "./PassportIdentitySection.js";
import { PassportLimitationsSection } from "./PassportLimitationsSection.js";
import { PassportRiskSection } from "./PassportRiskSection.js";
import type { PoolPassportData } from "./usePoolPassportData.js";

export function PoolPassportView({ data }: { readonly data: PoolPassportData }) {
  if (data.status === "not-found") {
    return (
      <section className="section-page">
        <header className="ui-page-head">
          <p className="ui-eyebrow">Research</p>
          <h1 className="ui-page-head__title">Pool Not Found</h1>
          <p className="ui-page-head__lede">
            The pool address you requested is not in the committed catalogue and could not be
            found in live market data.
          </p>
        </header>

        <p>
          <a href="#/research">Return to Research</a>
        </p>
      </section>
    );
  }

  if (data.status === "loading") {
    return (
      <section className="section-page">
        <header className="ui-page-head">
          <p className="ui-eyebrow">Research</p>
          <h1 className="ui-page-head__title">Loading Pool Data…</h1>
        </header>
      </section>
    );
  }

  return (
    <section className="section-page passport-page">
      <header className="ui-page-head">
        <p className="ui-eyebrow">Research</p>
        <h1 className="ui-page-head__title">Pool Risk Passport</h1>
        <p className="ui-page-head__lede">{data.pair}</p>
      </header>

      <div className="passport-content">
        <PassportIdentitySection
          catalogue={data.catalogue}
          poolAddress={data.poolAddress}
          dex={data.dex}
          pair={data.pair}
        />

        <PassportCoverageSection
          catalogue={data.catalogue}
          market={data.market}
          marketError={data.error}
        />

        <PassportRiskSection catalogue={data.catalogue} />

        <PassportLimitationsSection
          catalogue={data.catalogue}
          market={data.market}
          poolAddress={data.poolAddress}
        />
      </div>

      <footer className="passport-footer">
        <p>
          <a href="#/research">← Back to Research</a>
        </p>
      </footer>
    </section>
  );
}
