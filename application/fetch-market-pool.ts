/**
 * One pool's live market record, assembled from CoinGecko.
 *
 * This is the only place the live path touches the network. It reads a pool
 * detail resource, maps it through the adapter's mappers, and attaches
 * provenance, freshness and completeness. Everything downstream — a Discover
 * row, an Intelligence input — reads the normalized record and never the raw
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
import { mapPoolRecord } from "../adapters/coingecko/mappers/pool-record.js";
import type { RawIncluded, RawPoolResource } from "../adapters/coingecko/mappers/pool-record.js";
import { classifyFreshness } from "../core/market/freshness.js";
import type { MarketNetwork, MarketPoolRecord } from "../core/types/market-data.js";
import { toMarketProvenance, latestRetrievedAt } from "./market-provenance.js";
import { fetchOhlcvWithCompletion, fetchTradesWithCompletion } from "./fetch-market-data-completeness.js";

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

/**
 * Fetches and normalizes one pool with OHLCV and trades.
 *
 * The recording client wraps the real client once, so the provenance list is a
 * record of the requests that were made rather than a reconstruction. OHLCV and
 * trades are fetched independently and may fail silently — their absence is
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

  const response = await getPool(recorder.client, network, options.poolAddress, true);
  if (!response.ok) {
    throw new Error(
      `fetchMarketPool: pool ${options.poolAddress} failed with status ` +
        `${String(response.status)}: ${response.error}`,
    );
  }

  const body = response.data as DetailBody;
  if (body.data === undefined) {
    throw new Error(`fetchMarketPool: pool ${options.poolAddress} returned no data resource`);
  }

  const provenance = toMarketProvenance(recorder.calls());
  const retrievedAt = latestRetrievedAt(provenance) ?? deps.now();

  // Fetch OHLCV (hourly, last 48 hours) and trades (last 24 hours) in parallel.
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
      // If OHLCV or trades are incomplete, mark the whole record incomplete.
      completeness: {
        status:
          ohlcvResult.complete && tradesResult.complete ? "complete" : "incomplete",
        reason:
          ohlcvResult.complete && tradesResult.complete
            ? null
            : [ohlcvResult.reason, tradesResult.reason].filter(Boolean).join("; "),
        // Total pages: detail (1) + OHLCV pages + trades pages
        pages: 1 + ohlcvResult.pages + tradesResult.pages,
      },
      provenance,
    },
  );

  // Merge OHLCV and trades into the base record.
  return {
    ...baseRecord,
    ohlcv: ohlcvResult.ohlcv as typeof baseRecord.ohlcv,
    trades: tradesResult.trades as typeof baseRecord.trades,
  };
}
