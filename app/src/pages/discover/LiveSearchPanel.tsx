/**
 * The live search block: one input, one button, and the states it can be in.
 *
 * ## Why the input is its own control and not the committed filter box
 *
 * The committed search filters files the browser already holds. This one spends a
 * metered upstream call. Merging them into one box would make a keystroke cost
 * quota, and would leave a reader unable to tell which of the two searches their
 * text went to. So they are two controls with two labels, and the catalogue one
 * keeps its own hint that it reads only `data/`.
 *
 * ## Why the button is required rather than searching as you type
 *
 * Every search is an upstream request against a shared monthly quota. A search on
 * each keystroke would turn one reader typing a pool address into forty calls.
 * The button also gives the form a natural place to say what a search costs.
 *
 * ## Why the incomplete verdict is rendered beside the count
 *
 * A reader who sees forty rows will assume they are all of them. The verdict is
 * printed directly under the count, because that is where the wrong conclusion
 * forms. See `SearchBody.tsx`, which owns that block.
 */
import { Loading } from "../../components/Loading.js";
import { SearchBody } from "./SearchBody.js";
import { SEARCH_PAGES } from "./useLiveSearch.js";
import type { LiveSearch } from "./useLiveSearch.js";

export function LiveSearchPanel({ live }: { readonly live: LiveSearch }) {
  return (
    <section className="live-search" aria-labelledby="live-search-title">
      <header className="ui-section-head">
        <h2 className="ui-section-head__title" id="live-search-title">
          Search CoinGecko live
        </h2>
      </header>
      <p className="ui-hint">
        Searches every Solana pool CoinGecko indexes, not just the committed catalogue. Each
        search reads up to {SEARCH_PAGES} pages and costs an API request. Results are market
        data: they never authorise a simulation.
      </p>
      <SearchForm live={live} />
      <SearchOutput live={live} />
    </section>
  );
}

/** The area under the form: nothing, a spinner, or an answer. */
function SearchOutput({ live }: { readonly live: LiveSearch }) {
  const { state } = live;

  if (state.status === "idle") return null;
  if (state.status === "loading") return <Loading>Searching CoinGecko…</Loading>;

  return <SearchBody state={state} onRefresh={live.refresh} />;
}

function SearchForm({ live }: { readonly live: LiveSearch }) {
  const { state } = live;
  const busy = state.status === "loading";
  const query = state.status === "idle" ? "" : state.query;

  return (
    <form
      className="ui-search"
      onSubmit={(event) => {
        event.preventDefault();
        const input = new FormData(event.currentTarget).get("q");
        live.search(typeof input === "string" ? input : "");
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
          <button className="ui-button ui-button--quiet" type="button" onClick={live.clear}>
            Clear
          </button>
        )}
      </div>
    </form>
  );
}
