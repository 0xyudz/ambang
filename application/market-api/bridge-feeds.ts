/**
 * The bridge's discovery-feed operations.
 *
 * ## Why a feed is a bridge operation at all
 *
 * Discover's search box requires a reader to already have a word for what they
 * want. The two feeds answer the question a reader actually arrives with — "what
 * is happening on this network right now" — and they are the only doors into a
 * pool that has never been committed, named, or searched for. A pool created an
 * hour ago cannot be found any other way.
 *
 * ## Why neither feed is cached
 *
 * A feed is a ranking of a moment: "trending" and "newest" are claims about when
 * the list was read, not about the pools. Serving a replayed ranking to a later
 * caller under a `live` label would assert a freshness the payload no longer has,
 * and the `cached-live` relabel that makes the detail cache safe does not help
 * here — the ranking itself would be stale, not just the numbers in it.
 *
 * ## Why the completeness verdict travels in the payload
 *
 * Both feeds page at 20 rows with no total and no last-page marker — measured:
 * `new_pools` page 40 and `trending_pools` page 20 each returned a full 20 rows.
 * A caller that rendered the record count as "how many new pools there are" would
 * be making a claim the API never made. The verdict says `incomplete` and names
 * the ceiling, so the surface can say "20 of at least 20" rather than "20".
 */
import type { MarketResponse } from "./respond.js";
import type { BridgeRequest, BridgeShared } from "./bridge-shared.js";
import { fail, ok } from "./respond.js";
import { checkDuration, checkFeed, checkMethod, checkNetwork, checkPages, collect } from "./validate.js";
import type { Checked, CheckedDuration, FeedKind, SupportedNetwork } from "./validate.js";
import { fetchNewPoolFeed, fetchTrendingPoolFeed } from "../fetch-pool-feed.js";

/** A feed request that passed every check. */
type FeedTarget = {
  readonly network: SupportedNetwork;
  readonly feed: FeedKind;
  readonly pages: number;
  readonly duration: CheckedDuration | undefined;
};

/**
 * `GET /api/market/feeds?network=solana&feed=new|trending&pages=…&duration=…`
 *
 * Newest or trending pools, with the run's completeness verdict beside the
 * records. `duration` applies to trending only and is refused for `new`, because
 * the new-pools endpoint does not accept it — a parameter that is silently
 * ignored is a parameter a caller will believe took effect.
 */
export async function feedsResponse(
  shared: BridgeShared,
  request: BridgeRequest,
): Promise<MarketResponse> {
  const target = validateFeed(request);
  if (!target.ok) return fail(target.status, target.error);

  const { network, feed, pages, duration } = target.value;
  const options = { maxPages: pages, ...(duration === undefined ? {} : { duration }) };
  const key = `feed:${network}:${feed}:${String(pages)}:${duration ?? ""}`;

  try {
    const result = await shared.join(key, () =>
      feed === "new"
        ? fetchNewPoolFeed(shared.clientDeps(network), options)
        : fetchTrendingPoolFeed(shared.clientDeps(network), options),
    );
    return ok(result, "live");
  } catch (error) {
    return shared.upstreamFailure(error);
  }
}

/** The method and four parameters a feed request must satisfy, in order. */
function validateFeed(request: BridgeRequest): Checked<FeedTarget> {
  // The feed is checked before the duration because `checkDuration` needs it: `new_pools`
  // has no `duration`, so a duration sent with `feed=new` would be dropped upstream and
  // the caller would receive the newest pools believing it had asked for a trending
  // window. That coupling is why the two cannot be independent checks here.
  const checked = collect([
    checkMethod(request.method),
    checkNetwork(request.query.network ?? null),
    checkFeed(request.query.feed ?? null),
    checkPages(request.query.pages ?? null),
  ]);
  if (!checked.ok) return checked;

  const [, network, feed, pages] = checked.value;
  const duration = checkDuration(request.query.duration ?? null, feed);
  if (!duration.ok) return duration;

  return { ok: true, value: { network, feed, pages, duration: duration.value } };
}
