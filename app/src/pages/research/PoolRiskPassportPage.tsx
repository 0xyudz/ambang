/**
 * Pool Risk Passport Page — Route entry point for research passport investigation.
 */
import { useMemo } from "react";

import { Loading } from "../../components/Loading.js";
import { useDiscover } from "../discover/useDiscover.js";
import { PoolPassportView } from "./PoolPassportView.js";
import { usePoolPassportData } from "./usePoolPassportData.js";

export function PoolRiskPassportPage({ pool }: { readonly pool: string }) {
  const { status: catalogueStatus, rows } = useDiscover();

  const passportData = usePoolPassportData(pool, rows);

  // Determine overall page state
  const pageState: "loading" | "error" | "ready" = useMemo(() => {
    // If catalogue is still loading, show loading
    if (catalogueStatus === "loading") return "loading";

    // If passport data is still loading catalogue lookup, show loading
    if (passportData.status === "loading") return "loading";

    // If we have an error loading the page (catalogue load failed), show error
    if (catalogueStatus === "error") return "error";

    // Otherwise ready (even if pool not found, we show that in the view)
    return "ready";
  }, [catalogueStatus, passportData.status]);

  if (pageState === "loading") {
    return <Loading>Loading pool data…</Loading>;
  }

  if (pageState === "error") {
    return (
      <section className="section-page">
        <header className="ui-page-head">
          <p className="ui-eyebrow">Research</p>
          <h1 className="ui-page-head__title">Could Not Load Pool Data</h1>
          <p className="ui-page-head__lede">
            The catalogue could not be loaded. Please try again.
          </p>
        </header>

        <p>
          <a href="#/research">Return to Research</a>
        </p>
      </section>
    );
  }

  return <PoolPassportView data={passportData} />;
}
