/**
 * The Intelligence route's non-content states, each saying what it is about.
 *
 * ## Why a failed live read gets a page and not a link
 *
 * The previous fallback was a `.ui-empty` block containing only `Back to Discover`. Measured on
 * an invalid-JSON response, an `ERR_FAILED` and a 500, that page rendered `h1: []`,
 * `alerts: []` and a body whose only content was the link — so a reader could not tell which
 * pool had failed, or that anything had failed at all. G-7 permits `role="alert"` for a failed
 * market-data load, and the reader needs both halves of the finding: the pool, and the reason.
 *
 * ## Why the error kinds get different headlines
 *
 * "Live market data is not available in this build" and "the request could not be reached" lead
 * to different actions — stop retrying, versus retry. Both keep the bridge's own message beneath
 * the headline, so the reason is never replaced by a category word.
 *
 * ## Why `no-pool` is not an alert
 *
 * The bare `#/intelligence` route with an empty catalogue is a legitimate entry point, not a
 * failure: the nav links to it. G-7 forbids `role="alert"` on an ordinary state, so this one is
 * a plain sentence with a door to Discover.
 */
import { ScreenHead } from "../../components/ScreenHead.js";
import type { Crumb } from "../../components/ScreenHead.js";
import type { IntelligenceScreen } from "./intelligence-screen.js";

export function IntelligenceFailure({
  screen,
}: {
  readonly screen: Extract<IntelligenceScreen, { kind: "live-failed" | "error" }>;
}) {
  if (screen.kind === "error") {
    return <CommittedFailure screen={screen} />;
  }

  return <LiveFailure screen={screen} />;
}

/**
 * A committed read that failed, with the address it failed for.
 *
 * ## Why the address is here
 *
 * The page used to print `Pool intelligence` and "Could not read this pool: <message>" — no
 * subject at all. On a route whose entire purpose is to talk about one address, that is the one
 * word the sentence needs: an address typed with one character wrong, a pool whose snapshot was
 * deleted and an index file that would not parse all produced the same page, and the reader had no
 * way to tell which they were looking at. The live-failure branch below always carried its pool;
 * this one now does too.
 *
 * ## Why the pool travels as a crumb
 *
 * It goes somewhere — the pool's own page — so it is a link, and it stays usable with
 * middle-click and open-in-new-tab the way every other crumb in the product does. The address is
 * `encodeURIComponent`d for the same reason it is there: it came from the URL and is about to go
 * back into one.
 */
function CommittedFailure({
  screen,
}: {
  readonly screen: Extract<IntelligenceScreen, { kind: "error" }>;
}) {
  return (
    <section className="section-page intelligence-page">
      <ScreenHead
        trail={poolTrail(screen.pool)}
        title="Pool intelligence"
        lede={READ_FAILED_LEDE}
      />
      <p className="ui-empty ui-empty--error" role="alert">
        {screen.pool === null ? "Could not read the catalogue" : `Could not read this pool`}:{" "}
        {screen.message}
      </p>
      <p className="intelligence-head__actions">
        <a className="ui-button ui-button--secondary" href="#/discover">
          Back to Discover
        </a>
      </p>
    </section>
  );
}

function LiveFailure({
  screen,
}: {
  readonly screen: Extract<IntelligenceScreen, { kind: "live-failed" }>;
}) {
  return (
    <section className="section-page intelligence-page">
      <ScreenHead
        trail={poolTrail(screen.pool)}
        title="Intelligence: Live Market Data"
        lede={LIVE_FAILED_LEDE}
      />

      <div className="ui-empty ui-empty--error" role="alert">
        <p>{screen.headline}</p>
        <p>{screen.message}</p>
        <p className="intelligence-head__actions">
          <a className="ui-button ui-button--secondary" href="#/discover">
            Back to Discover
          </a>
        </p>
      </div>
    </section>
  );
}

/**
 * The bare route with nothing to be about.
 *
 * The nav links here, so arriving with no pool and no committed catalogue is ordinary. The
 * sentence says what the page would do with a pool rather than apologising for the empty list.
 */
export function IntelligenceNoPool() {
  return (
    <section className="section-page intelligence-page">
      <ScreenHead trail={[]} title="Pool intelligence" lede={NO_POOL_LEDE} />
      <p className="intelligence-head__actions">
        <a className="ui-button ui-button--secondary" href="#/discover">
          Choose a pool on Discover
        </a>
      </p>
    </section>
  );
}

/**
 * The pool as an ancestor crumb, or no segment at all when the failure has no pool.
 *
 * ## Why the area comes first
 *
 * The ready state's trail is `Intelligence › <pool>` (`IntelligenceHead`), so the failure
 * states carry the same two segments: a reader who lands on a failure and then retries should
 * not see the trail change shape under them. The address, not the word "Pool", is what the
 * middle segment says — a failed read is exactly when the reader needs it, because an address
 * typed one character wrong and a pool whose snapshot was deleted produced the same page.
 *
 * `null` yields no pool segment rather than a crumb reading `Home › Intelligence › null`,
 * which is worse than a shorter trail.
 */
function poolTrail(pool: string | null): readonly Crumb[] {
  const area: Crumb = { label: "Intelligence", href: "#/intelligence" };
  if (pool === null) return [area];
  return [area, { label: pool, href: `#/pool/${encodeURIComponent(pool)}` }];
}

/** What a failed committed read is about: the read, not the pool. */
const READ_FAILED_LEDE =
  "This page reads what has been recorded about one pool. That read did not succeed, so " +
  "nothing here is a statement about the pool — only about the read.";

/** What a failed live read is about. */
const LIVE_FAILED_LEDE =
  "This pool is not in the committed catalogue, so this page reads live CoinGecko market " +
  "data. That read did not succeed, so there is nothing on this page to show about it.";

/** What the bare route would do with a pool. */
const NO_POOL_LEDE =
  "Intelligence reads what has been recorded about one pool, and what one live reading " +
  "says when nothing has been recorded. Pick a pool to begin.";
