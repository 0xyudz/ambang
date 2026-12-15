/**
 * A pool the committed catalogue does not name, read live.
 *
 * ## Why this is its own page and not the catalogue page with a different body
 *
 * The catalogue page is built around what was recorded: a Basic/Advanced switch, a history list,
 * a Planner door and an Intelligence door. None of those exist for a pool with no snapshot, and
 * rendering the switch would offer a view of evidence that does not exist. So the live page has
 * its own head and no doors that imply a committed record.
 *
 * ## Why the body is the committed page's composition
 *
 * The page used to render one bespoke card (`LivePoolRecord`) and nothing else. That made the
 * same pool look like a different product depending on whether the catalogue happened to name it,
 * and the committed page's furniture — four KPI cards, a chart beside a passport, three fact
 * cards, the closing verdict, the two scans — is the design sheet's own. `LivePoolReady` owns that
 * arrangement over a live record; this file owns the state machine and the head.
 *
 * ## Why the address is repeated in the head
 *
 * It is the one identifier that survives every state: while loading, after a failure, and beside a
 * record whose name the API may have omitted. A reader can copy it out of the page in any of
 * those states.
 *
 * ## Why the retry is a button and not a link
 *
 * A retry must not navigate. The address is already in the route, so re-reading it is a state
 * change, and a link that appeared to retry but reloaded the page would also lose the origin
 * information the reader was looking at.
 */
import { Loading } from "../../components/Loading.js";
import { ScreenHead } from "../../components/ScreenHead.js";
import { CopyableAddress } from "./CopyableAddress.js";
import { LivePoolReady } from "./LivePoolReady.js";
import { usePoolLiquidity } from "./usePoolLiquidity.js";
import { useTokenSeries } from "./useTokenSeries.js";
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
      {/*
       * The head is the shared one, so this page's crumb is built by the same component as every
       * other screen's. It used to write `Discover / live pool` itself — a lowercase placeholder
       * where the trailing segment should name the page the reader is on, and a `/` where
       * `ScreenHead` draws `›`. The title is already the pool's name or address, so the crumb now
       * trails that, and the two cannot disagree.
       */}
      <ScreenHead
        trail={[{ label: "Discover", href: "#/discover" }]}
        title={title(state, pool)}
        subject={<CopyableAddress value={pool} what="pool address" />}
        lede={LIVE_LEDE}
        controls={
          state.status === "ready" ? (
            <HeadActions pool={pool} onRefresh={onRefresh} />
          ) : undefined
        }
      />
      <Body pool={pool} state={state} onRefresh={onRefresh} />
    </section>
  );
}

/**
 * The live page's one-sentence purpose.
 *
 * It states the boundary rather than the content: this page reads CoinGecko's market record,
 * which is neither a committed snapshot nor technical evidence, and a reader who took it for
 * either would be reading a different product's page.
 */
const LIVE_LEDE =
  "This pool is not in the committed catalogue, so this page reads live CoinGecko market " +
  "data. It is not a committed snapshot and not technical evidence.";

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
  // The liquidity read is its own request with its own lifecycle, so the hook is called
  // unconditionally here — before the early returns — and simply not rendered until the record
  // is available. Calling it inside the ready branch would break the rule of hooks the moment
  // the state changed.
  const liquidity = usePoolLiquidity();
  // Same rule for the token-series read: its own lifecycle, its own cost, its own button.
  const tokenSeries = useTokenSeries();

  if (state.status === "loading") {
    return (
      <Loading>
        Reading live market data for <span className="mono">{pool}</span>…
      </Loading>
    );
  }
  if (state.status === "error") return <Failed state={state} onRefresh={onRefresh} />;

  return (
    <LivePoolReady
      pool={pool}
      record={state.record}
      liquidity={liquidity}
      tokenSeries={tokenSeries}
    />
  );
}

/**
 * The head's controls: the structured evidence view, a re-read of this address, and the way back
 * to the list it was found on.
 *
 * The committed page puts its two doors in this slot — size a position, research this pool. A live
 * page's doors are different because its evidence is: the Passport renders the `research-only`
 * capability with the live reason and names both scans as unrecorded, and a re-read is the only
 * action the reading itself supports. No execution door appears — the Planner door further down the
 * page opens the sizing form on this live series, where the Run control is withheld.
 */
function HeadActions({ pool, onRefresh }: { readonly pool: string; readonly onRefresh: () => void }) {
  return (
    <p className="pool-detail__actions">
      <a
        className="ui-button ui-button--secondary"
        href={`#/research-passport/${encodeURIComponent(pool)}`}
      >
        Open Pool Risk Passport
      </a>
      <button className="ui-button ui-button--quiet" type="button" onClick={onRefresh}>
        Refresh live data
      </button>
      <a className="ui-button ui-button--quiet" href="#/discover">
        Back to Discover
      </a>
    </p>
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
 * `unavailable` is separated because it is a fact about this build rather than about the pool: a
 * static deployment that has no API layer answers it for every address, and the reader can stop
 * retrying when they see it.
 */
function errorHeadline(kind: MarketErrorKind): string {
  if (kind === "unavailable") return "Live pool data is not available in this build.";
  if (kind === "invalid") return "This pool address could not be read.";
  if (kind === "network") return "The live data could not be reached.";

  return "The live pool read failed.";
}
