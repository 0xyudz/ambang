/**
 * Unified search: one input, one result list, commits and live merged.
 *
 * ## Why there is one search box now
 *
 * Users want one primary search experience. The catalogue remains authoritative
 * internally, but the UI presents one seamless search across both sources.
 * Committed pools show their capability; live-only pools show theirs.
 */
import { Loading } from "../../components/Loading.js";
import { PoolCard } from "./PoolCard.js";
import { LivePoolCard } from "./LivePoolCard.js";
import { SEARCH_PAGES } from "./useLiveSearch.js";
import type { UnifiedSearch } from "./useUnifiedSearch.js";

export function UnifiedSearchPanel({ unified }: { readonly unified: UnifiedSearch }) {
  return (
    <section className="unified-search" aria-labelledby="unified-search-title">
      <header className="ui-section-head">
        <h2 className="ui-section-head__title" id="unified-search-title">
          Search pools
        </h2>
      </header>
      <p className="ui-hint">
        Search the committed Ambang catalogue and CoinGecko live discovery. Committed pools may be
        simulated; live-only pools show market data only. Each search reads up to {SEARCH_PAGES} pages
        and costs an API request.
      </p>
      <SearchForm unified={unified} />
      <SearchOutput unified={unified} />
    </section>
  );
}

function SearchForm({ unified }: { readonly unified: UnifiedSearch }) {
  const { state } = unified;
  const busy = state.status === "loading";
  const query = state.status === "idle" ? "" : state.query;

  return (
    <form
      className="ui-search"
      onSubmit={(event) => {
        event.preventDefault();
        const input = new FormData(event.currentTarget).get("q");
        unified.search(typeof input === "string" ? input : "");
      }}
    >
      <div className="ui-search__row">
        <label className="ui-field">
          <span>Pool address, token, pair, or venue</span>
          <input
            className="ui-search__input"
            type="search"
            name="q"
            key={query}
            defaultValue={query}
            maxLength={64}
            placeholder="e.g. SOL/USDC, or a pool address"
          />
        </label>
        <button className="ui-button ui-button--primary" type="submit" disabled={busy}>
          {busy ? "Searching…" : "Search"}
        </button>
        {state.status === "idle" || state.status === "loading" ? null : (
          <button className="ui-button ui-button--quiet" type="button" onClick={unified.clear}>
            Clear
          </button>
        )}
      </div>
    </form>
  );
}

function SearchOutput({ unified }: { readonly unified: UnifiedSearch }) {
  const { state } = unified;

  if (state.status === "idle") return null;
  if (state.status === "loading") return <Loading>Searching pools…</Loading>;

  const { results, liveError } = state;

  return (
    <>
      {liveError ? (
        <p className="ui-hint ui-hint--warning">
          Live search incomplete: {liveError}. Showing committed results only.
        </p>
      ) : null}

      <p className="discover__count" role="status">
        {results.length} {results.length === 1 ? "result" : "results"}
        {state.query ? ` for "${state.query}"` : ""}
      </p>

      {results.length === 0 ? (
        <p className="ui-empty">No pools found. Try a different search term.</p>
      ) : (
        <ul className="discover-list">
          {results.map((result) => (
            <li key={result.key} className="discover-list__item">
              {result.source === "committed" && result.discover ? (
                <PoolCard row={result.discover} />
              ) : result.source === "live" && result.pool ? (
                <LivePoolCard record={result.pool} />
              ) : result.source === "both" && result.discover && result.pool ? (
                <>
                  <PoolCard row={result.discover} />
                </>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
