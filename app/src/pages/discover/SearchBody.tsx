/**
 * What a live search shows once it has an answer, or an error.
 *
 * ## Why this is split from the panel
 *
 * The panel owns the input and the button; this file owns what appears under
 * them. The split is where the honesty rules live: the count, the completeness
 * verdict, the failed-refresh note and the two no-result wordings all have to
 * agree about whether the result set was exhausted, and keeping them together
 * means a change to one is visible beside the others.
 *
 * ## Why an incomplete no-result is worded as a warning rather than an answer
 *
 * "No pool found" and "no pool found in the pages we searched" are different
 * claims, and only the second is supported when the ceiling was hit. The API has
 * no last-page marker, so a miss is never proof of absence.
 */
import { LivePoolCard } from "./LivePoolCard.js";
import { completenessLabel } from "./live-figures.js";
import { SEARCH_PAGES } from "./useLiveSearch.js";
import type { LiveSearchState } from "./useLiveSearch.js";
import type { MarketErrorKind } from "../../state/market-client.js";

type Ready = Extract<LiveSearchState, { status: "ready" }>;
type Failed = Extract<LiveSearchState, { status: "error" }>;

/** Everything under the search form. */
export function SearchBody({
  state,
  onRefresh,
}: {
  readonly state: Exclude<LiveSearchState, { status: "idle" } | { status: "loading" }>;
  readonly onRefresh: () => void;
}) {
  if (state.status === "error") return <SearchError state={state} onRetry={onRefresh} />;

  return (
    <div className="live-search__results">
      <ResultHead state={state} onRefresh={onRefresh} />
      {state.staleError === null ? null : (
        <p className="ui-empty ui-empty--error" role="alert">
          Refresh failed: {state.staleError} The rows below are from the last successful
          search.
        </p>
      )}
      {state.records.length === 0 ? <NoResults state={state} /> : <RecordList state={state} />}
    </div>
  );
}

/** The count, the completeness verdict, and the refresh action. */
function ResultHead({ state, onRefresh }: { readonly state: Ready; readonly onRefresh: () => void }) {
  const count = state.records.length;
  const noun = count === 1 ? "pool" : "pools";

  return (
    <div className="live-search__head">
      <p className="discover__count" role="status">
        {count} {noun} returned for “{state.query}”, mapped from up to {SEARCH_PAGES} page(s).
      </p>
      <p className="live-search__completeness">{completenessLabel(state.completeness)}</p>
      <button className="ui-button ui-button--secondary" type="button" onClick={onRefresh}>
        Refresh
      </button>
    </div>
  );
}

/**
 * No rows.
 *
 * The two cases are different facts. A `complete` verdict means CoinGecko returned
 * nothing for this text; an `incomplete` one means the search stopped at its own
 * ceiling and the pool may be deeper, which is not the same as absent.
 */
function NoResults({ state }: { readonly state: Ready }) {
  if (state.completeness.status === "complete") {
    return (
      <div className="ui-empty">
        <p>CoinGecko returned no pool for “{state.query}”.</p>
        <p>The search ran to an empty page, so this is a genuine no-match.</p>
      </div>
    );
  }

  return (
    <div className="ui-empty">
      <p>No pool was found in the pages that were searched.</p>
      <p>
        This is not proof the pool is absent: CoinGecko returns no last-page marker, so the
        result set may continue past the ceiling. Try a more specific query, such as the pool
        address.
      </p>
    </div>
  );
}

function RecordList({ state }: { readonly state: Ready }) {
  return (
    <ul className="pool-list">
      {state.records.map((record) => (
        <li key={record.poolAddress}>
          <LivePoolCard record={record} />
        </li>
      ))}
    </ul>
  );
}

function SearchError({ state, onRetry }: { readonly state: Failed; readonly onRetry: () => void }) {
  return (
    <div className="ui-empty ui-empty--error" role="alert">
      <p>{errorHeadline(state.kind)}</p>
      <p>{state.error}</p>
      <button className="ui-button ui-button--secondary" type="button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

/**
 * One sentence per failure kind.
 *
 * `unavailable` is separated from the rest because it is the only one that is a
 * fact about this build rather than about the request or the API, and the reader
 * can stop retrying when they see it.
 */
function errorHeadline(kind: MarketErrorKind): string {
  if (kind === "unavailable") return "Live search is not available in this build.";
  if (kind === "invalid") return "That search was rejected.";
  if (kind === "network") return "The search could not reach the server.";

  return "The search failed.";
}
