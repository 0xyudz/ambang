import { useState } from "react";

import { PoolRow } from "./PoolRow.js";
import { filterEntries } from "./pool-selection.js";
import { usePoolList } from "./usePoolList.js";

/**
 * The catalogue screen. Search is client-side over the index; the browser never
 * calls Coingecko. A pool that is not in the snapshot set is not silently
 * dropped — the empty and no-match states explain how to add one.
 */
export function PoolPickerPage() {
  const { status, entries, details, error } = usePoolList();
  const [query, setQuery] = useState("");
  const filtered = filterEntries(entries, query);

  return (
    <section className="pool-picker">
      <header className="pool-picker__header">
        <h1>Find a pool</h1>
        <p>
          Pick a Solana pool that already has a snapshot. The browser reads only the
          <code> data/</code> files; this page never calls the API.
        </p>
      </header>

      <label className="pool-picker__search">
        <span>Search by pool address, token symbol, or pool name</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="e.g. SOL, USDC, or a pool address"
        />
      </label>

      {status === "loading" ? <p className="state">Loading the snapshot catalogue…</p> : null}
      {status === "empty" ? <EmptyState /> : null}
      {status === "error" ? (
        <p className="state state--error">Could not load the catalogue: {error}</p>
      ) : null}
      {status === "ready" && filtered.length === 0 ? <NoMatch query={query} /> : null}
      {status === "ready" && filtered.length > 0 ? (
        <ul className="pool-list">
          {filtered.map((entry) => (
            <li key={entry.pool}>
              <PoolRow entry={entry} snapshot={details.get(entry.pool) ?? null} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function EmptyState() {
  return (
    <div className="state">
      <p>
        No snapshots yet. Run <code>npm run snapshot</code> to fetch data.
      </p>
      <p>A pool that is not in the catalogue is never fetched live.</p>
    </div>
  );
}

function NoMatch({ query }: { readonly query: string }) {
  return (
    <div className="state">
      <p>No pool matches “{query}”.</p>
      <p>
        To add one, run <code>npm run snapshot</code> after adding it to
        <code> config/pools.json</code>.
      </p>
    </div>
  );
}
