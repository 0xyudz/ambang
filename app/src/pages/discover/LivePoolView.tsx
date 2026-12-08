/**
 * A pool the committed catalogue does not name, read live.
 *
 * ## Why this is its own page and not the catalogue page with a different body
 *
 * The catalogue page is built around what was recorded: a Basic/Advanced switch,
 * a history list, a Planner door and an Intelligence door. None of those exist for
 * a pool with no snapshot, and rendering the switch would offer a view of evidence
 * that does not exist. So the live page has its own head and no doors that imply a
 * committed record.
 *
 * ## Why the address is repeated in the head
 *
 * It is the one identifier that survives every state: while loading, after a
 * failure, and beside a record whose name the API may have omitted. A reader can
 * copy it out of the page in any of those states.
 *
 * ## Why the retry is a button and not a link
 *
 * A retry must not navigate. The address is already in the route, so re-reading it
 * is a state change, and a link that appeared to retry but reloaded the page would
 * also lose the origin information the reader was looking at.
 */
import { Loading } from "../../components/Loading.js";
import { LivePoolRecord } from "./LivePoolRecord.js";
import type { LivePoolState } from "./useLivePool.js";
import type { MarketErrorKind } from "../../state/market-client.js";

type Failed = Extract<LivePoolState, { readonly status: "error" }>;

export function LivePoolView({
  pool,
  state,
  onRefresh,
}: {
  readonly pool: string;
  readonly state: LivePoolState;
  readonly onRefresh: () => void;
}) {
  return (
    <section className="pool-detail">
      <header className="ui-page-head pool-detail__header">
        <p className="pool-detail__crumb">
          <a href="#/discover">Discover</a> / live pool
        </p>
        <h1 className="ui-page-head__title">{title(state, pool)}</h1>
        <p className="pool-detail__address mono">{pool}</p>
        <p className="ui-hint">
          This pool is not in the committed catalogue, so this page reads live CoinGecko
          market data. It is not a committed snapshot and not technical evidence.
        </p>
      </header>
      <Body pool={pool} state={state} onRefresh={onRefresh} />
    </section>
  );
}

/** The name the API supplied, else the address, else a neutral heading while loading. */
function title(state: LivePoolState, pool: string): string {
  if (state.status !== "ready") return "Live pool";
  return state.record.name.present ? state.record.name.value : pool;
}

function Body({
  pool,
  state,
  onRefresh,
}: {
  readonly pool: string;
  readonly state: LivePoolState;
  readonly onRefresh: () => void;
}) {
  if (state.status === "loading") {
    return (
      <Loading>
        Reading live market data for <span className="mono">{pool}</span>…
      </Loading>
    );
  }
  if (state.status === "error") return <Failed state={state} onRefresh={onRefresh} />;

  return (
    <>
      <LivePoolRecord record={state.record} />
      <p className="pool-detail__actions">
        <a className="ui-button ui-button--secondary" href="#/discover">
          Back to Discover
        </a>
        <button className="ui-button ui-button--quiet" type="button" onClick={onRefresh}>
          Refresh live data
        </button>
      </p>
    </>
  );
}

function Failed({ state, onRefresh }: { readonly state: Failed; readonly onRefresh: () => void }) {
  return (
    <div className="ui-empty ui-empty--error" role="alert">
      <p>{errorHeadline(state.kind)}</p>
      <p>{state.error}</p>
      <p className="pool-detail__actions">
        <button className="ui-button ui-button--secondary" type="button" onClick={onRefresh}>
          Try again
        </button>
        <a className="ui-button ui-button--quiet" href="#/discover">
          Back to Discover
        </a>
      </p>
    </div>
  );
}

/**
 * One sentence per failure kind.
 *
 * `unavailable` is separated because it is a fact about this build rather than about
 * the pool: a static deployment that has no API layer answers it for every address,
 * and the reader can stop retrying when they see it.
 */
function errorHeadline(kind: MarketErrorKind): string {
  if (kind === "unavailable") return "Live pool data is not available in this build.";
  if (kind === "invalid") return "This pool address could not be read.";
  if (kind === "network") return "The live data could not be reached.";

  return "The live pool read failed.";
}
