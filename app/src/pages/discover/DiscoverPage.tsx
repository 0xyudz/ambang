import { useMemo, useState } from "react";

import { Loading } from "../../components/Loading.js";
import { DiscoverControls } from "./DiscoverControls.js";
import { DiscoverHeader } from "./DiscoverHeader.js";
import { DiscoverList, sortRows } from "./DiscoverList.js";
import { UnifiedSearchPanel } from "./UnifiedSearchPanel.js";
import { EMPTY_QUERY, filterOptions, filterRows, isFiltered } from "./discover-filters.js";
import { useDiscover } from "./useDiscover.js";
import { useUnifiedSearch } from "./useUnifiedSearch.js";
import type { DiscoverQuery } from "./discover-filters.js";

/**
 * Discover: unified search across committed catalogue and live CoinGecko.
 *
 * ## Why there is one search now
 *
 * Users want one search experience. The committed catalogue remains authoritative
 * internally, but the UI presents one seamless search merging both sources.
 * When a pool exists in both, it shows with its committed capability status.
 * Live-only pools show their live capability ("Data unavailable").
 *
 * ## Why the catalogue filters remain for committed results only
 *
 * The unified search shows all matching results. Filters (DEX, mechanism, capability,
 * coverage) apply only to committed pools, since live pools have no recorded coverage
 * or mechanism data. Users can still filter the catalogue after searching.
 */
export function DiscoverPage() {
  const { status, rows, error, warnings } = useDiscover();
  const [query, setQuery] = useState<DiscoverQuery>(EMPTY_QUERY);
  const unified = useUnifiedSearch(rows);

  const options = useMemo(() => filterOptions(rows), [rows]);
  const filtered = useMemo(() => sortRows(filterRows(rows, query)), [rows, query]);

  return (
    <section className="discover">
      <DiscoverHeader />

      {status === "loading" ? <Loading>Reading the catalogue and its evidence…</Loading> : null}
      {status === "error" ? (
        <p className="ui-empty ui-empty--error" role="alert">
          Could not load the catalogue: {error}
        </p>
      ) : null}
      {status === "empty" ? <EmptyCatalogue /> : null}

      {status === "ready" ? (
        <>
          {/* Unified search component - always visible for primary search */}
          <UnifiedSearchPanel unified={unified} />

          {/* Catalogue-only view when not searching - hidden when unified search is active */}
          {unified.state.status === "idle" ? (
            <>
              <DiscoverControls query={query} options={options} onChange={setQuery} />
              <Warnings warnings={warnings} />
              <p className="discover__count" role="status">
                {countLine(filtered.length, rows.length, query)}
              </p>
              {filtered.length === 0 ? (
                <NoMatch query={query} onClear={() => setQuery(EMPTY_QUERY)} />
              ) : (
                <DiscoverList rows={filtered} />
              )}
            </>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

/** "6 of 6 pools", plus what the filters are doing, so a filtered view is never silent. */
function countLine(shown: number, total: number, query: DiscoverQuery): string {
  const noun = total === 1 ? "pool" : "pools";
  if (!isFiltered(query)) return `${total} ${noun} in the committed catalogue.`;
  return `${shown} of ${total} ${noun} match the current search and filters.`;
}

function Warnings({ warnings }: { readonly warnings: readonly string[] }) {
  if (warnings.length === 0) return null;

  return (
    <ul className="discover__warnings">
      {warnings.map((warning) => (
        <li key={warning}>{warning}</li>
      ))}
    </ul>
  );
}

function EmptyCatalogue() {
  return (
    <div className="ui-empty">
      <p>
        No snapshots are committed. Run <code>npm run snapshot</code> to record one, then
        reload this page.
      </p>
      <p>A pool that is not in the catalogue is never fetched live.</p>
    </div>
  );
}

function NoMatch({
  query,
  onClear,
}: {
  readonly query: DiscoverQuery;
  readonly onClear: () => void;
}) {
  const searched = query.text.trim();

  return (
    <div className="ui-empty">
      <p>
        {searched === ""
          ? "No pool in the committed catalogue matches these filters."
          : `No pool in the committed catalogue matches “${searched}”.`}
      </p>
      <p>
        This filter reads the committed catalogue only. To add a pool here, add it to{" "}
        <code>config/pools.json</code> and run <code>npm run snapshot</code>. To look for a
        pool Ambang has not recorded, use the live CoinGecko search below.
      </p>
      <button type="button" className="ui-button ui-button--secondary" onClick={onClear}>
        Clear search and filters
      </button>
    </div>
  );
}
