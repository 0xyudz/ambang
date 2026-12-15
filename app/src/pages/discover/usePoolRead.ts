/**
 * One live ranking on Discover: which list was read, and what it returned.
 *
 * ## Why the two hooks become one state
 *
 * Discover had two live panels and two hooks: `usePoolDiscovery` for the top-pools and
 * megafilter lists, `usePoolFeed` for the newest and trending feeds. They were separate
 * because they were separate panels, and the panels were separate because the feeds were
 * once buttons under a committed catalogue. Now that both are one table of the same
 * record type, the split only costs the reader a second set of controls and a second
 * table for the same columns — and it made four buttons look like two unrelated pairs.
 *
 * ## What is preserved from each hook, and why
 *
 * Everything that was a claim rather than a mechanism:
 *
 *   - `SORTS_BY_LIST` still restricts the two discovery lists to the sorts their endpoint
 *     honours. The feeds take no sort at all, because their endpoint has none.
 *   - `DEFAULT_DISCOVERY` is still the `top` list by 24h volume, and it is still read once
 *     on arrival through `runMountRead`, so `StrictMode` cannot spend two metered calls.
 *   - `requestId` still drops a superseded response, so a reader who switches from
 *     "deepest" to "trending" never sees one ranking under the other's heading.
 *   - A settled state still carries the request that produced it, so a label cannot
 *     describe a request the rows did not come from.
 *
 * ## Why a feed read carries no sort and no floor
 *
 * `new_pools` and `trending` are provider rankings with their own ordering. Offering a
 * sort control for them would be offering a parameter their endpoint does not take, and a
 * control that silently does nothing is worse than no control. The panel therefore hides
 * the sort and floor for a feed, exactly as it already hid the floor for the top list.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { fetchLiveDiscovery, fetchLiveFeed } from "../../state/market-client.js";
import { runMountRead } from "./mount-read.js";
import type {
  DiscoveryKind,
  DiscoveryPayload,
  DiscoverySort,
  FeedKind,
  FeedPayload,
  MarketErrorKind,
} from "../../state/market-client.js";
import type { MarketResult } from "../../state/market-client.js";

/** How many pages one read asks for. One page is 20 rows and one metered call. */
export const DISCOVERY_PAGES = 1;
export const FEED_PAGES = 1;

/**
 * The sorts offered per discovery list.
 *
 * Deliberately not one shared list: the top-pools endpoint accepts only its two
 * volume/transaction sorts, and offering `reserve_in_usd_desc` there would be a control
 * that silently falls back to volume. The megafilter accepts all five because all five
 * are in its documented enum.
 */
export const SORTS_BY_LIST: Readonly<Record<DiscoveryKind, readonly DiscoverySort[]>> = {
  top: ["h24_volume_usd_desc", "h24_tx_count_desc"],
  megafilter: [
    "h6_trending",
    "h24_volume_usd_desc",
    "h24_tx_count_desc",
    "reserve_in_usd_desc",
    "pool_created_at_desc",
  ],
};

/** The words a control uses for each sort, so a screen does not invent its own. */
export const SORT_LABELS: Readonly<Record<DiscoverySort, string>> = {
  h6_trending: "Trending (6h)",
  h24_volume_usd_desc: "24h volume, highest first",
  h24_tx_count_desc: "24h transactions, most first",
  reserve_in_usd_desc: "Liquidity, deepest first",
  pool_created_at_desc: "Newest pools first",
};

/** Which hook family a read belongs to: a discovery list, or a feed. */
export type ReadKind = DiscoveryKind | FeedKind;

/**
 * What one read asked for, kept beside its result so a label cannot drift.
 *
 * `sort` and `minReserveUsd` are only meaningful for a discovery list. They are optional
 * rather than absent because the settled state is one type: a feed read is a real read
 * that produced real rows, and giving it a separate state shape would mean two output
 * branches rendering the same table.
 */
export type ReadRequest = {
  readonly kind: ReadKind;
  readonly sort?: DiscoverySort;
  /** Absent means no reserve floor was applied. */
  readonly minReserveUsd?: number;
};

/** A discovery request always carries its sort: the endpoint requires one. */
export type DiscoveryRequestState = ReadRequest & {
  readonly kind: DiscoveryKind;
  readonly sort: DiscoverySort;
};

export type ReadState =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly request: ReadRequest }
  | {
      readonly status: "failed";
      readonly request: ReadRequest;
      readonly error: string;
      readonly reason: MarketErrorKind;
    }
  | {
      readonly status: "ready";
      readonly request: ReadRequest;
      readonly payload: DiscoveryPayload | FeedPayload;
      readonly origin: "live" | "cached-live";
    };

export type PoolRead = {
  readonly state: ReadState;
  readonly load: (request: ReadRequest) => void;
  readonly clear: () => void;
};

/** Whether a read kind is one of the two provider feeds rather than a discovery list. */
export function isFeedKind(kind: ReadKind): kind is FeedKind {
  return kind === "new" || kind === "trending";
}

/**
 * What either endpoint settles to.
 *
 * The two fetchers return different payload types but the same envelope — the same
 * `ok`/`error`/`kind` failure shape and the same `origin` on success — so one union is
 * enough for one output branch to read.
 */
type ReadResult = MarketResult<DiscoveryPayload> | MarketResult<FeedPayload>;

/**
 * A settled response as page state, separated so it can be asserted without React.
 *
 * `request` is passed in rather than read from the payload because the payload carries
 * the *kind* and the *scope* the provider produced, not the filter values the reader
 * chose — and the panel labels its own controls with those.
 */
export function readStateFrom(
  request: ReadRequest,
  result: ReadResult,
): Exclude<ReadState, { readonly status: "idle" } | { readonly status: "loading" }> {
  if (!result.ok) return { status: "failed", request, error: result.error, reason: result.kind };

  return { status: "ready", request, payload: result.data, origin: result.origin };
}

/**
 * One read per request, whichever endpoint it belongs to.
 *
 * The two fetchers return different payload types but the same envelope, so the branch is
 * on the kind and the state assignment is shared. Keeping the branch here rather than in
 * the hook means `readStateFrom` is still one function a test can call.
 */
function read(request: ReadRequest): Promise<ReadResult> {
  if (isFeedKind(request.kind)) {
    return fetchLiveFeed(request.kind, FEED_PAGES);
  }

  return fetchLiveDiscovery({
    kind: request.kind,
    pages: DISCOVERY_PAGES,
    // A discovery read always has a sort; the endpoint requires one and the panel never
    // offers a list without it.
    sort: request.sort ?? SORTS_BY_LIST[request.kind][0] ?? "h24_volume_usd_desc",
    ...(request.minReserveUsd === undefined ? {} : { minReserveUsd: request.minReserveUsd }),
  });
}

export function usePoolRead(initial: ReadRequest | null = null): PoolRead {
  const [state, setState] = useState<ReadState>({ status: "idle" });
  const requestId = useRef(0);
  const asked = useRef(false);

  const load = useCallback((request: ReadRequest) => {
    const id = requestId.current + 1;
    requestId.current = id;
    setState({ status: "loading", request });

    void read(request).then((result) => {
      // A response for a superseded read is dropped, not rendered: a reader who switched
      // from "deepest" to "trending" must not see one ranking under the other's heading.
      if (requestId.current !== id) return;
      setState(readStateFrom(request, result));
    });
  }, []);

  const clear = useCallback(() => {
    requestId.current += 1;
    setState({ status: "idle" });
  }, []);

  useEffect(() => {
    runMountRead(initial, asked, load);
  }, [initial, load]);

  return { state, load, clear };
}

/**
 * The ranking the page opens on: the provider's own top-pools list by 24h volume.
 *
 * A value rather than a literal in the page, so the panel and a test can both name it
 * and neither can drift to a different question. It is the `top` list and not the
 * megafilter because the megafilter needs a filter to be meaningful, and it is
 * `h24_volume_usd_desc` because "the pools moving the most money" is the question a
 * reader arrives with.
 */
export const DEFAULT_DISCOVERY: DiscoveryRequestState = {
  kind: "top",
  sort: "h24_volume_usd_desc",
};
