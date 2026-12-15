/**
 * One pool's live market record, assembled from CoinGecko.
 *
 * This is the only place the live path touches the network. It reads a pool
 * detail resource, maps it through the adapter's mappers, and attaches
 * provenance, freshness and completeness. Everything downstream â€” a Discover
 * row, an Intelligence input â€” reads the normalized record and never the raw
 * JSON.
 *
 * OHLCV and trades are fetched independently by helpers in
 * `fetch-market-data-completeness.ts`, which track pagination and report
 * whether all requested data was retrieved. If either is incomplete, the
 * pool record is marked `incomplete`.
 *
 * ## What this function is not allowed to do
 *
 * It does not classify a pool, authorize a simulation, or write a snapshot.
 */
import type { ApiClient } from "../adapters/coingecko/client.js";
import { createRecordingClient } from "../adapters/coingecko/recording-client.js";
import { getPool } from "../adapters/coingecko/endpoints/pools.js";
import { UpstreamFailure } from "../adapters/coingecko/provider-error.js";
import { mapPoolRecord } from "../adapters/coingecko/mappers/pool-record.js";
import type { RawIncluded, RawPoolResource } from "../adapters/coingecko/mappers/pool-record.js";
import { classifyFreshness } from "../core/market/freshness.js";
import type { MarketNetwork, MarketPoolRecord } from "../core/types/market-data.js";
import { toMarketProvenance, latestRetrievedAt } from "./market-provenance.js";
import { fetchOhlcvWithCompletion, fetchTradesWithCompletion } from "./fetch-market-data-completeness.js";
import type { OhlcvResult, TradesResult } from "./fetch-market-data-completeness.js";

/** The `include` set this builder requests, and the reason each is there. */
export const POOL_INCLUDE = "dex,base_token,quote_token";

export type FetchMarketPoolDeps = {
  readonly client: ApiClient;
  /** Injected clock, returning ISO8601 UTC. */
  readonly now: () => string;
  readonly network?: MarketNetwork;
  /** Freshness window in milliseconds. Defaults to the core default. */
  readonly freshForMs?: number;
};

export type FetchMarketPoolOptions = {
  /** Raw on-chain address. Never the `solana_`-prefixed id. */
  readonly poolAddress: string;
};

type DetailBody = {
  readonly data?: RawPoolResource;
  readonly included?: readonly RawIncluded[];
};

/** A detail body whose `data` resource has been proven present. */
type PresentDetailBody = {
  readonly data: RawPoolResource;
  readonly included?: readonly RawIncluded[];
};

/**
 * Fetches and normalizes one pool with OHLCV and trades.
 *
 * The recording client wraps the real client once, so the provenance list is a
 * record of the requests that were made rather than a reconstruction. OHLCV and
 * trades are fetched independently and may fail silently â€” their absence is
 * marked explicitly in the record.
 *
 * Completeness reflects whether all requested data was retrieved:
 * - `complete`: detail + all OHLCV in window + all trades in window retrieved.
 * - `incomplete`: detail succeeded but OHLCV/trades hit page limits or errors.
 */
export async function fetchMarketPool(
  deps: FetchMarketPoolDeps,
  options: FetchMarketPoolOptions,
): Promise<MarketPoolRecord> {
  const network = deps.network ?? "solana";
  const recorder = createRecordingClient(deps.client, deps.now);

  const body = await readDetail(recorder.client, network, options.poolAddress);

  const provenance = toMarketProvenance(recorder.calls());
  const retrievedAt = latestRetrievedAt(provenance) ?? deps.now();

  // OHLCV and trades are independent reads, and each reports its own completion, so
  // the record is complete only when both are.
  const ohlcvResult = await fetchOhlcvWithCompletion(recorder.client, network, options.poolAddress, retrievedAt);
  const tradesResult = await fetchTradesWithCompletion(recorder.client, network, options.poolAddress, retrievedAt);

  const baseRecord = mapPoolRecord(
    { network, resource: body.data, included: body.included ?? [], retrievedAt },
    {
      origin: "live",
      freshness: classifyFreshness({
        retrievedAt,
        now: deps.now(),
        ...(deps.freshForMs === undefined ? {} : { freshForMs: deps.freshForMs }),
      }),
      // A whole record is incomplete if either half is: a card that showed complete
      // figures while one series was truncated would be the exact overclaim the
      // completeness field exists to prevent.
      completeness: completenessOf(ohlcvResult, tradesResult),
      provenance,
    },
  );

  return {
    ...baseRecord,
    ohlcv: ohlcvResult.ohlcv as typeof baseRecord.ohlcv,
    trades: tradesResult.trades as typeof baseRecord.trades,
  };
}

/**
 * The record's completeness, from the two independent halves.
 *
 * A page count, not a fetch count: detail is one page, plus the OHLCV and trades pages the
 * two helpers actually retrieved.
 */
function completenessOf(ohlcv: OhlcvResult, trades: TradesResult): MarketPoolRecord["completeness"] {
  const both = ohlcv.complete && trades.complete;

  return {
    status: both ? "complete" : "incomplete",
    reason: both ? null : [ohlcv.reason, trades.reason].filter(Boolean).join("; "),
    pages: 1 + ohlcv.pages + trades.pages,
  };
}

/**
 * The detail read, with its two failures turned into typed throws.
 *
 * Extracted so `fetchMarketPool` reads as the assembly it is. The distinction that
 * matters is kept here: a provider failure throws `UpstreamFailure`, which carries the
 * provider's own `error_code` so the bridge can tell a plan limit from a bad key; a body
 * with no `data` resource is a different finding — the request succeeded and the answer
 * was empty — so it throws a plain `Error` and the bridge reports it as unreachable
 * rather than blaming credentials that worked.
 */
async function readDetail(client: ApiClient, network: MarketNetwork, poolAddress: string): Promise<PresentDetailBody> {
  const response = await getPool(client, network, poolAddress, POOL_INCLUDE);

  if (!response.ok) {
    throw new UpstreamFailure(
      `fetchMarketPool: pool ${poolAddress} failed with status ` +
        `${String(response.status)}: ${response.error}`,
      response.status,
      response.providerError ?? null,
    );
  }

  const body = response.data as DetailBody;
  if (body.data === undefined) {
    throw new Error(`fetchMarketPool: pool ${poolAddress} returned no data resource`);
  }

  return { data: body.data, ...(body.included === undefined ? {} : { included: body.included }) };
}

