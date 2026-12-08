/**
 * Research: the modules that are being implemented.
 *
 * Pool Risk Passport is now a functional standalone module.
 * Other modules remain partially available as embedded panels.
 */
import { useEffect, useState } from "react";

import { Combobox } from "../../components/Combobox.js";
import { resolveModules } from "./research-links.js";
import { STATE_LABEL, RESEARCH_MODULES } from "./research-modules.js";
import { useLinkablePools } from "./useLinkablePools.js";
import { useDiscover } from "../discover/useDiscover.js";
import type { ResearchState } from "./research-modules.js";
import type { ResolvedModule } from "./research-links.js";

export function ResearchPage() {
  const modules = resolveModules(useLinkablePools());
  const { status: catalogueStatus, rows } = useDiscover();
  const [selectedPool, setSelectedPool] = useState<string | null>(null);

  // Auto-select first pool if available
  useEffect(() => {
    if (catalogueStatus === "ready" && rows.length > 0 && !selectedPool) {
      setSelectedPool(rows[0]!.entry.pool);
    }
  }, [catalogueStatus, rows, selectedPool]);

  const passportModule = modules.find((m) => m.id === "pool-risk-passport");

  return (
    <section className="section-page">
      <header className="ui-page-head">
        <p className="ui-eyebrow">Research</p>
        <h1 className="ui-page-head__title">Pool Investigation Workspace</h1>
        <p className="ui-page-head__lede">
          Investigate the evidence, observations, and limitations of individual liquidity
          pools. Understand what is known and what remains unknown.
        </p>
      </header>

      {/* Pool Risk Passport Quick Access */}
      <section className="research-passport-access">
        <h2>Pool Risk Passport</h2>
        <p>
          Investigate a pool's identity, available evidence, risk observations, and data
          limitations.
        </p>

        {catalogueStatus === "ready" && rows.length > 0 ? (
          <div className="research-passport-selector">
            <Combobox
              label="Select a pool:"
              options={rows.map((row) => ({
                value: row.entry.pool,
                label: `${row.entry.name} (${row.entry.dex})`,
              }))}
              value={selectedPool || ""}
              onChange={setSelectedPool}
              placeholder="Choose a pool..."
            />

            {selectedPool && (
              <a href={`#/research-passport/${selectedPool}`} className="ui-button ui-button--primary">
                Open Passport
              </a>
            )}
          </div>
        ) : catalogueStatus === "loading" ? (
          <p>Loading pools…</p>
        ) : (
          <p>No pools available. Visit Discover to load the catalogue.</p>
        )}
      </section>

      {/* Other Research Modules */}
      <section className="research-modules">
        <h2>Other Research Modules</h2>

        <ul className="research-list">
          {modules.map((module) => (
            <li key={module.id}>
              <ModuleCard module={module} />
            </li>
          ))}
        </ul>

        <p className="research-list__note">
          Pool Risk Passport is now fully functional. Other modules are partially available as
          panels on result cards or pool detail pages. Use the pool selector above to open the
          Passport for any committed pool.
        </p>
      </section>
    </section>
  );
}

function ModuleCard({ module }: { readonly module: ResolvedModule }) {
  return (
    <article className={`research-card research-card--${module.state}`}>
      <header className="research-card__head">
        <h2 className="research-card__title">{module.name}</h2>
        <p className={`ui-status ${TONE[module.state]}`}>{STATE_LABEL[module.state]}</p>
      </header>

      <p className="research-card__question">{module.question}</p>
      <p className="research-card__today">{module.today}</p>

      {module.href === null || module.linkLabel === null ? null : (
        <p className="research-card__link">
          <a href={module.href}>{module.linkLabel}</a>
        </p>
      )}
    </article>
  );
}

/**
 * The two module states as chip tones.
 *
 * "Fully implemented" is `present` (lime) and "Research available" is `present` (fern).
 * Both are actionable: a reader can open them.
 */
const TONE: Readonly<Record<ResearchState, string>> = {
  live: "ui-status--present",
  "research-only": "ui-status--present",
};
