/**
 * The bridge's discovery operations: top pools and the megafilter.
 *
 * ## Why this is its own bridge module
 *
 * `bridge-feeds.ts` serves the two ranked feeds, which take no filter. These two
 * take a filter and a sort, so their validation differs: `list`, `sort`,
 * `min_reserve_usd` and `min_pool_age_hours` are only meaningful here. Keeping them
 * in a separate file means the feed route cannot accidentally accept a parameter it
 * would then ignore, which is the failure mode `checkDuration`'s comment describes.
 *
 * ## Why nothing here is cached
 *
 * Same reason as the feeds: a ranking of a moment is a claim about when it was
 * read. A replayed ranking served under a `live` label would assert a freshness the
 * payload no longer has, and the `cached-live` relabel that makes a detail read safe
 * does not help — the *ordering* would be stale, not just the numbers in it.
 *
 * ## Why the completeness verdict travels with the records
 *
 * Neither endpoint reports a total or a last-page marker. The megafilter additionally
 * filters *before* paging, so a page with fewer than 20 rows does not mean the result
 * set ended — it may mean the filter matched fewer pools on that page. The verdict
 * therefore says `incomplete` and names the ceiling that stopped the walk, and the
 * surface prints the `scope` sentence rather than composing its own.
 */
import type { MarketResponse } from "./respond.js";
import type { BridgeRequest, BridgeShared } from "./bridge-shared.js";
import { fail, ok } from "./respond.js";
import {
  checkMethod,
  checkNetwork,
  checkPages,
  collect,
} from "./validate.js";
import type { Checked, SupportedNetwork } from "./validate.js";
import {
  checkDiscoveryList,
  checkDiscoverySort,
  checkNonNegative,
} from "./validate-discovery.js";
import type { CheckedDiscoveryList, CheckedDiscoverySort } from "./validate-discovery.js";
import { fetchDiscovery } from "../fetch-pool-discovery.js";

/** A discovery request that passed every check. */
type DiscoveryTarget = {
  readonly network: SupportedNetwork;
  readonly list: CheckedDiscoveryList;
  readonly pages: number;
  readonly sort: CheckedDiscoverySort | undefined;
  readonly minReserveUsd: number | undefined;
  readonly minPoolAgeHours: number | undefined;
};

/**
 * `GET /api/market/discovery?network=solana&list=top|megafilter&pages=…&sort=…&min_reserve_usd=…&min_pool_age_hours=…`
 *
 * Top pools or filtered pools, with the run's completeness verdict beside the
 * records and a `scope` sentence describing what the list covers.
 */
export async function discoveryResponse(
  shared: BridgeShared,
  request: BridgeRequest,
): Promise<MarketResponse> {
  const target = validateDiscovery(request);
  if (!target.ok) return fail(target.status, target.error);

  const { network, list, pages, sort, minReserveUsd, minPoolAgeHours } = target.value;
  const key = `discovery:${network}:${list}:${String(pages)}:${sort ?? ""}:${String(minReserveUsd ?? "")}:${String(minPoolAgeHours ?? "")}`;

  try {
    const result = await shared.join(key, () =>
      fetchDiscovery(shared.clientDeps(network), {
        kind: list,
        maxPages: pages,
        ...(sort === undefined ? {} : { sort }),
        ...(minReserveUsd === undefined ? {} : { minReserveUsd }),
        ...(minPoolAgeHours === undefined ? {} : { minPoolAgeHours }),
      }),
    );
    return ok(result, "live");
  } catch (error) {
    return shared.upstreamFailure(error);
  }
}

/** The method and seven parameters a discovery request must satisfy, in order. */
function validateDiscovery(request: BridgeRequest): Checked<DiscoveryTarget> {
  const required = collect([
    checkMethod(request.method),
    checkNetwork(request.query.network ?? null),
    checkDiscoveryList(request.query.list ?? null),
    checkPages(request.query.pages ?? null),
  ]);
  if (!required.ok) return required;

  const [, network, list, pages] = required.value;
  const optional = validateOptional(request);
  if (!optional.ok) return optional;

  const [sort, minReserveUsd, minPoolAgeHours] = optional.value;

  return { ok: true, value: { network, list, pages, sort, minReserveUsd, minPoolAgeHours } };
}

/**
 * The three parameters that may be absent.
 *
 * Split from the required four so the first failure reported is the most
 * fundamental one — a bad `list` is reported before a bad `sort` — and so neither
 * function carries all seven checks in one complexity budget.
 */
function validateOptional(
  request: BridgeRequest,
): Checked<readonly [CheckedDiscoverySort | undefined, number | undefined, number | undefined]> {
  return collect([
    checkDiscoverySort(request.query.sort ?? null),
    checkNonNegative(request.query.min_reserve_usd ?? null, "min_reserve_usd"),
    checkNonNegative(request.query.min_pool_age_hours ?? null, "min_pool_age_hours"),
  ]);
}
