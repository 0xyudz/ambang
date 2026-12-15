/**
 * Unified search: one input, one result list, commits and live merged.
 *
 * ## Why there is one search box now
 *
 * Users want one primary search experience. The catalogue remains authoritative
 * internally, but the UI presents one seamless search across both sources.
 * Committed pools show their capability; live-only pools show theirs.
 *
 * ## Why the result list is `.pool-list`
 *
 * The catalogue below uses `.pool-list` — no marker, no indent, a stack of
 * cards. Search results used to be wrapped in a `.discover-list` class that had
 * no CSS rule at all, so the same card appeared as a 40px-indented bullet on one
 * half of the screen and as a card on the other. There is one list style in this
 * product and this is it; the `.discover-list` classes are gone rather than
 * styled, because a second rule for the same object is how two designs start.
 *
 * ## Why the messages come from `search-messages.ts`
 *
 * Four outcomes, three tones, and only one of them is amber. Composing them here
 * as a chain of ternaries is how a network query came to be announced as "Live
 * search incomplete" — the sentence was right and the tone was wrong.
 */
import { Loading } from "../../components/Loading.js";
import { PoolCard } from "./PoolCard.js";
import { LivePoolCard } from "./LivePoolCard.js";
import { SEARCH_PAGES } from "./useLiveSearch.js";
import { emptySearchCopy, liveMessage } from "./search-messages.js";
import type { ComposedResult } from "./unified-results.js";
import type { UnifiedSearch } from "./useUnifiedSearch.js";

/**
 * One search row: a box over both sources, and the results it returns.
 *
 * ## Why there is no heading above the row
 *
 * The design sheet puts the search field directly under the page's lede, as one wide framed
 * row — no title, no card head. A heading here pushed the page's four headline figures below
 * the fold for a word ("Search pools") that the field's own visible label already says. The
 * section keeps an accessible name so a screen reader's landmark list is not left with an
 * anonymous region; what it loses is a line of type the design does not have.
 *
 * ## Why the explanatory sentence is under the row and not above it
 *
 * It is a qualification on what a search does — committed pools may be simulated, live-only
 * ones may not — so it belongs where a reader looks after deciding to search, not between the
 * lede and the box they came to use. Every claim is still visible; only its position changed.
 *
 * ## Why the result list is `.pool-list`
 *
 * The catalogue below uses `.pool-list` — no marker, no indent, a stack of
 * cards. Search results used to be wrapped in a `.discover-list` class that had
 * no CSS rule at all, so the same card appeared as a 40px-indented bullet on one
 * half of the screen and as a card on the other. There is one list style in this
 * product and this is it; the `.discover-list` classes are gone rather than
 * styled, because a second rule for the same object is how two designs start.
 *
 * ## Why the messages come from `search-messages.ts`
 *
 * Four outcomes, three tones, and only one of them is amber. Composing them here
 * as a chain of ternaries is how a network query came to be announced as "Live
 * search incomplete" — the sentence was right and the tone was wrong.
 */
export function UnifiedSearchPanel({ unified }: { readonly unified: UnifiedSearch }) {
  return (
    <section className="unified-search" aria-label="Search pools">
      <div className="discover__search-panel">
        <SearchForm unified={unified} />
        <p className="ui-hint">
          Search the committed Ambang catalogue and CoinGecko live discovery. Committed pools may be
          simulated; live-only pools show market data only. Each search reads up to {SEARCH_PAGES} pages
          and costs an API request.
        </p>
      </div>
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
  const { state, results } = unified;

  if (state.status === "idle") return null;
  if (state.status === "loading") return <Loading>Searching pools…</Loading>;

  return (
    <>
      <LiveNotice unified={unified} />
      <p className="discover__count" role="status">
        {countLine(results, unified.catalogueTotal)}
      </p>
      {results.length === 0 ? <NoResults query={state.query} /> : <ResultList unified={unified} />}
    </>
  );
}

/**
 * The live half's verdict, in the tone it deserves.
 *
 * `role="status"` on the warning only: it is the one line a screen-reader user
 * must be told about, because it explains why the list is shorter than the query
 * implies. The muted hints are qualifications, not news, and announcing them
 * would interrupt the result count that follows.
 */
function LiveNotice({ unified }: { readonly unified: UnifiedSearch }) {
  if (unified.state.status !== "ready") return null;

  const message = liveMessage(unified.state.live);
  if (message === null) return null;

  if (message.tone === "warning") {
    return (
      <p className="ui-hint ui-hint--warning" role="status">
        {message.text}
      </p>
    );
  }

  return <p className="ui-hint ui-hint--muted">{message.text}</p>;
}

/**
 * "N of M pools match the current search and filters."
 *
 * Both numbers, always: a count of the visible cards alone cannot tell a reader
 * whether the query or a filter is what shortened the list. The denominator is
 * the whole committed catalogue, so the sentence answers "how much of the
 * catalogue am I looking at" rather than "how much of what I already found".
 *
 * Live records are counted separately and only when some matched, because they
 * are not in the committed catalogue and adding them to either number would make
 * the sentence say something untrue.
 */
function countLine(results: readonly ComposedResult[], catalogueTotal: number): string {
  const committed = results.filter((result) => result.source !== "live").length;
  const live = results.filter((result) => result.source === "live").length;
  // The noun agrees with the denominator: "1 of 6 pools", not "1 of 6 pool".
  const noun = catalogueTotal === 1 ? "pool" : "pools";
  const base =
    `${String(committed)} of ${String(catalogueTotal)} ${noun} ` +
    "match the current search and filters.";

  if (live === 0) return base;
  return `${base} ${String(live)} live CoinGecko ${live === 1 ? "pool" : "pools"} also matched.`;
}

function ResultList({ unified }: { readonly unified: UnifiedSearch }) {
  return (
    <ul className="pool-list">
      {unified.results.map((result) => (
        <li key={result.key}>
          {result.discover ? <PoolCard row={result.discover} /> : null}
          {result.discover === null && result.pool ? <LivePoolCard record={result.pool} /> : null}
        </li>
      ))}
    </ul>
  );
}

/**
 * What was searched, and what to try next.
 *
 * The headline names the field the query read, so a reader can tell "this
 * address is not in the catalogue" from "this search never looked at addresses".
 */
function NoResults({ query }: { readonly query: string }) {
  const copy = emptySearchCopy(query);

  return (
    <div className="ui-empty">
      <p>{copy.headline}</p>
      <p>{copy.detail}</p>
      <p>{copy.next}</p>
    </div>
  );
}
