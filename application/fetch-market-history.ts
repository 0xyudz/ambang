/**
 * A pool's history over a caller-chosen window, for Historical Market Analysis.
 *
 * ## Why this exists when the detail read already carries candles
 *
 * The detail read (`fetch-market-pool.ts`) fetches hourly OHLCV for roughly the
 * last 48 hours and trades for roughly the last 24 hours, because that is the
 * window a Discover card and a first look need. A historical question is a
 * different question — "what did this pool do over the last month" — and it was
 * previously unanswerable: the surface could only slice the ~48h window it had.
 *
 * Measured on a deep Solana pool, this endpoint can genuinely answer a longer one:
 * a `day` request with `limit=1000` returned **183 rows spanning 182 days**, and
 * `before_timestamp` paged further back (44 more rows to 2026-04-30). Hourly
 * returned 1000 rows spanning 999 hours. Those are the real ceilings, and this
 * module reports where it stopped rather than implying it reached the beginning.
 *
 * ## The two API facts this module is built around
 *
 *   1. `start_timestamp` is **not a parameter**. Paging backwards with
 *      `before_timestamp` is the only way to walk history; a loop built around
 *      `start_timestamp` silently returns page one forever. `fetchOhlcvRange` owns
 *      that loop and stops on an empty page.
 *   2. A `limit=1000` day request returns ~6 months, not 1000 rows. The cap is the
 *      API's, not the parameter's, so the loop terminates on an empty page or on
 *      its own ceiling — never on a row count.
 *
 * ## What the coverage object is for
 *
 * The candles a reader sees are only meaningful alongside the window that was
 * actually achieved. `coverage` therefore reports the requested span, the span the
 * rows cover, the page count and the loop's own stop reason — so a window that was
 * truncated says so, and a young pool with one candle says that instead of looking
 * like a month of quiet trading.
 *
 * ## What this module will not do
 *
 * It does not interpolate a missing interval, does not carry a figure forward, and
 * does not convert an absent value to zero. A gap is a gap and is reported as one.
 *
 * ## Why the parts live elsewhere
 *
 * The window arithmetic is `market-history-window.ts` (no network, and worth
 * asserting without a client), and the trade tape is `market-history-trades.ts`
 * (whose failure must not fail the candles). What remains here is the candle loop
 * and the assembly.
 */
import type { ApiClient } from "../adapters/coingecko/client.js";
import { createRecordingClient } from "../adapters/coingecko/recording-client.js";
import { fetchOhlcvRange } from "../adapters/coingecko/endpoints/ohlcv.js";
import { mapCandles } from "../adapters/coingecko/mappers/ohlcv.js";
import { classifyFreshness } from "../core/market/freshness.js";
import { absent, present } from "../core/market/observed.js";
import type { Candle } from "../core/types/candle.js";
import type {
  Freshness,
  MarketNetwork,
  MarketProvenance,
  MarketTrade,
  Observed,
} from "../core/types/market-data.js";
import { latestRetrievedAt, toMarketProvenance } from "./market-provenance.js";
import { MAX_CANDLE_PAGES, coverageOf, windowStart } from "./market-history-window.js";
import type { HistoryCoverage, HistoryTimeframe } from "./market-history-window.js";
import { readTrades } from "./market-history-trades.js";

/** Re-exported so a caller names one module, not three. */
export type { HistoryCoverage, HistoryTimeframe };
export { HISTORY_TIMEFRAMES, MAX_TRADE_WINDOW_DAYS } from "./market-history-window.js";

export type HistoryDeps = {
  readonly client: ApiClient;
  readonly now: () => string;
  readonly network?: MarketNetwork;
  readonly freshForMs?: number;
};

export type HistoryOptions = {
  /** Raw on-chain address. Never the `solana_`-prefixed id. */
  readonly poolAddress: string;
  readonly timeframe: HistoryTimeframe;
  readonly days: number;
};

export type MarketHistory = {
  readonly poolAddress: string;
  readonly network: MarketNetwork;
  readonly ohlcv: Observed<readonly Candle[]>;
  readonly trades: Observed<readonly MarketTrade[]>;
  readonly coverage: HistoryCoverage;
  /** Why the trades half is absent, when it is a read failure. `null` otherwise. */
  readonly tradesReason: string | null;
  readonly origin: "live";
  readonly freshness: Freshness;
  readonly provenance: readonly MarketProvenance[];
};

/**
 * Reads a pool's candles over the requested window, plus recent trades.
 *
 * The candle loop runs first because it is the module's subject; trades are read
 * afterwards and their failure is reported in the record rather than thrown, so a
 * plan that does not include the trades endpoint still yields a usable candle
 * series. That distinction is the same one `trades.ts` documents: "the plan does
 * not include this" and "the pool did not trade" are different findings.
 */
export async function fetchMarketHistory(
  deps: HistoryDeps,
  options: HistoryOptions,
): Promise<MarketHistory> {
  const network = deps.network ?? "solana";
  const recorder = createRecordingClient(deps.client, deps.now);
  // One instant anchors the window for both halves, so the candle window and the trade
  // window cannot disagree about when "now" is.
  const windowNow = deps.now();

  const candles = await readCandles(recorder.client, network, options, windowNow);
  const trades = await readTrades({
    client: recorder.client,
    network,
    poolAddress: options.poolAddress,
    requestedDays: options.days,
    now: windowNow,
  });

  const provenance = toMarketProvenance(recorder.calls());
  const retrievedAt = latestRetrievedAt(provenance) ?? windowNow;

  return {
    poolAddress: options.poolAddress,
    network,
    ohlcv: candles.observed,
    trades: trades.observed,
    coverage: { ...candles.coverage, tradesDays: trades.days },
    tradesReason: trades.reason,
    origin: "live",
    freshness: classifyFreshness({
      retrievedAt,
      // Measured *after* the reads, not before. The bytes arrived during them, so the
      // window instant would be earlier than `retrievedAt` and every successful read
      // would classify as "retrieved-at is in the future" — an `unknown` freshness on
      // data that had just arrived. The window instant and the age instant are two
      // different questions and only the first may be captured up front.
      now: deps.now(),
      ...(deps.freshForMs === undefined ? {} : { freshForMs: deps.freshForMs }),
    }),
    provenance,
  };
}

type CandlesOutcome = {
  readonly observed: Observed<readonly Candle[]>;
  readonly coverage: Omit<HistoryCoverage, "tradesDays">;
};

/**
 * The candle half.
 *
 * A malformed row makes `mapCandles` throw, and that is deliberate rather than
 * caught: a series with a corrupt candle would silently change every percentage
 * computed from it, so the whole read is refused and the surface says why. That is
 * different from a *failed request*, which `fetchOhlcvRange` also throws on; both
 * reach the bridge as an upstream failure with the sentence intact.
 */
async function readCandles(
  client: ApiClient,
  network: MarketNetwork,
  options: HistoryOptions,
  now: string,
): Promise<CandlesOutcome> {
  const result = await fetchOhlcvRange(client, {
    network,
    pool: options.poolAddress,
    timeframe: options.timeframe,
    oldestWantedTs: windowStart(options.days, now),
    maxPages: MAX_CANDLE_PAGES,
  });

  const mapped = mapCandles(result.rows);

  return {
    observed:
      mapped.length > 0 ? present(mapped) : absent(emptyCandleReason(options.timeframe)),
    coverage: coverageOf(mapped, result.pages, result.stopReason, options),
  };
}

/** The sentence a young pool gets, which is a fact about the pool and not an error. */
function emptyCandleReason(timeframe: HistoryTimeframe): string {
  return (
    `This pool returned no ${timeframe} candles for the requested window. A pool created ` +
    "recently may have too little history to fill a bucket yet."
  );
}
