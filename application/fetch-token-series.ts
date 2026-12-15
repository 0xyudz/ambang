/**
 * A token's market series: candles across every pool, and the tape behind them.
 *
 * ## Why this is a separate read from the pool history
 *
 * `fetch-market-history.ts` answers "what did **this pool** do". This answers "what did **this
 * token** do", and the two are not interchangeable in either direction:
 *
 *   - A token's candles come from whichever pool CoinGecko considered most liquid, and the
 *     response does not name it. So a token series cannot be attributed to a venue.
 *   - A token's tape is aggregated across **every** pool that trades it, and each row carries its
 *     own `pool_address` and `pool_dex`. So the tape *is* attributable, row by row.
 *
 * A reader comparing venues needs the second; a reader reading one pool's history needs the first.
 * Collapsing them would attribute one venue's activity to another, which is the comparison this
 * product exists to make possible.
 *
 * ## What this module refuses to claim
 *
 *   - **No pool attribution for the candles.** The response carries `data` and `meta` and nothing
 *     else; `meta` names two tokens and no pool. `seriesPool` is therefore always `null` with a
 *     sentence, rather than being filled in with the pool the caller happened to be looking at.
 *   - **No unit taken from `meta.quote`.** Measured: SOL's series reported `quote: MONERO`, USDC's
 *     `quote: Stellar`, JUP's `quote: SOL` — the source pool's quote asset — while every returned
 *     close was USD. The `meta` block travels as context about the source pool and is never
 *     printed as the unit of a candle.
 *   - **No direction from the provider's `kind`.** On a token tape `kind` is relative to the
 *     *pool's* base token; measured on USDC, four of eight rows labelled `buy` had USDC as the
 *     `from` side. `mapTokenTrades` derives direction from the two addresses instead.
 *   - **No interpolation of a gap**, no carry-forward, no absent-as-zero.
 *
 * ## Why the two halves have different failure rules
 *
 * The candle series is this module's subject; the tape is corroboration. A tape the plan does not
 * include must not remove candles the caller asked for, so `readTokenTape` reports its failure in
 * the result rather than throwing. A failed *candle* read does throw, because a series with no
 * subject is not a partial answer.
 */
import type { ApiClient } from "../adapters/coingecko/client.js";
import { createRecordingClient } from "../adapters/coingecko/recording-client.js";
import { fetchTokenOhlcvRange } from "../adapters/coingecko/endpoints/token-history.js";
import type { TokenTradingPeriod } from "../adapters/coingecko/endpoints/token-history.js";
import { mapCandles } from "../adapters/coingecko/mappers/ohlcv.js";
import { readTokenSeriesSource } from "../adapters/coingecko/mappers/token-series-source.js";
import type { TokenSeriesSource } from "../adapters/coingecko/mappers/token-series-source.js";
import { classifyFreshness } from "../core/market/freshness.js";
import { absent, present } from "../core/market/observed.js";
import type { Candle } from "../core/types/candle.js";
import type {
  Freshness,
  MarketNetwork,
  MarketProvenance,
  Observed,
} from "../core/types/market-data.js";
import { latestRetrievedAt, toMarketProvenance } from "./market-provenance.js";
import { coverageOf, windowStart } from "./market-history-window.js";
import type { HistoryCoverage, HistoryTimeframe } from "./market-history-window.js";
import { readTokenTape } from "./token-series-tape.js";
import type { TokenTapeOutcome } from "./token-series-tape.js";

/** Re-exported so a caller names one module. */
export type { TokenTapeOutcome } from "./token-series-tape.js";
export type { TokenSeriesSource } from "../adapters/coingecko/mappers/token-series-source.js";

/** Pages of candles a token read will fetch. Each page is one metered call. */
export const MAX_TOKEN_CANDLE_PAGES = 10;

export type TokenSeriesDeps = {
  readonly client: ApiClient;
  readonly now: () => string;
  readonly network?: MarketNetwork;
  readonly freshForMs?: number;
};

export type TokenSeriesOptions = {
  /** Raw on-chain token address. Never a `solana_`-prefixed id. */
  readonly tokenAddress: string;
  readonly timeframe: HistoryTimeframe;
  readonly days: number;
  /** How far back the tape reaches. Defaults to the provider's own `1d`. */
  readonly tradingPeriod?: TokenTradingPeriod;
};

/**
 * One token's series, with the attribution limits stated as fields.
 *
 * ## Why `seriesPool` is a field rather than an omission
 *
 * The honest answer to "which pool did these candles come from" is "the provider did not say".
 * Leaving the field out would let a surface fill the gap with the pool the reader arrived from,
 * which would be a fabricated attribution. So it is present, always `null`, and carries the
 * sentence explaining why — a caller that wants a pool-attributed series is told to use the pool
 * endpoint rather than silently receiving the wrong series.
 *
 * ## Why `coverage` is the history module's type and not a second declaration
 *
 * A token series is measured the same way a pool series is — the requested window, the achieved
 * span, the loop's stop reason — so it reuses `coverageOf` and its type. Declaring a parallel
 * shape here would be a second place to get "`page-ceiling` is not `exhausted`" wrong, and the
 * two would drift the first time one of them gained a field. The only difference is that a token
 * read has no trade *range*, so `tradesDays` is not part of it: the tape is a lookback window
 * named by `tradingPeriod`, not a day count clamped to the range endpoint's limit.
 */
export type TokenSeriesCoverage = Omit<HistoryCoverage, "tradesDays">;

export type TokenSeries = {
  readonly tokenAddress: string;
  readonly network: MarketNetwork;
  /** Always `null`: the token OHLCV response names no pool. */
  readonly seriesPool: null;
  /** Why `seriesPool` is `null`. Never empty. */
  readonly seriesPoolReason: string;
  readonly source: TokenSeriesSource;
  readonly ohlcv: Observed<readonly Candle[]>;
  readonly coverage: TokenSeriesCoverage;
  readonly tape: TokenTapeOutcome;
  readonly origin: "live";
  readonly freshness: Freshness;
  readonly provenance: readonly MarketProvenance[];
};

/**
 * Reads one token's candles and recent tape.
 *
 * The candle loop runs first because it is the subject; the tape is read afterwards and its
 * failure is reported beside an absent list rather than thrown, so a plan without the token trades
 * endpoint still yields a usable candle series.
 */
export async function fetchTokenSeries(
  deps: TokenSeriesDeps,
  options: TokenSeriesOptions,
): Promise<TokenSeries> {
  const network = deps.network ?? "solana";
  const recorder = createRecordingClient(deps.client, deps.now);
  const windowNow = deps.now();

  const candles = await readTokenCandles(recorder.client, network, options, windowNow);
  const tape = await readTokenTape({
    client: recorder.client,
    network,
    tokenAddress: options.tokenAddress,
    ...(options.tradingPeriod === undefined ? {} : { tradingPeriod: options.tradingPeriod }),
  });

  const provenance = toMarketProvenance(recorder.calls());
  const retrievedAt = latestRetrievedAt(provenance) ?? windowNow;

  return {
    tokenAddress: options.tokenAddress,
    network,
    seriesPool: null,
    seriesPoolReason: NO_POOL_REASON,
    source: candles.source,
    ohlcv: candles.observed,
    coverage: candles.coverage,
    tape,
    origin: "live",
    freshness: classifyFreshness({
      retrievedAt,
      now: deps.now(),
      ...(deps.freshForMs === undefined ? {} : { freshForMs: deps.freshForMs }),
    }),
    provenance,
  };
}

/**
 * Why the candles cannot be attributed to a pool.
 *
 * Names the alternative rather than only the gap: a reader who needs a venue-attributed series has
 * a place to get one, and telling them so is the difference between a limitation and a dead end.
 */
const NO_POOL_REASON =
  "The token OHLCV endpoint returns candles from whichever pool CoinGecko considers the token's " +
  "most liquid, and does not report which pool that was. These candles are the token's, not any " +
  "one venue's. For a pool-attributed series, read the pool's own history.";

type CandlesOutcome = {
  readonly observed: Observed<readonly Candle[]>;
  readonly coverage: TokenSeries["coverage"];
  readonly source: TokenSeriesSource;
};

/**
 * The candle half.
 *
 * A malformed row makes `mapCandles` throw, and that is deliberate: a series with a corrupt candle
 * would silently change every percentage computed from it, so the whole read is refused and the
 * surface says why. That is different from a *failed request*, which `fetchTokenOhlcvRange` also
 * throws on; both reach the bridge as an upstream failure with the sentence intact.
 *
 * The source metadata is read from the last page's body, because that is the one the recorder
 * still holds — but it is read from *a* page rather than assumed, and a page that carried no `meta`
 * yields absent fields with reasons rather than blanks.
 */
async function readTokenCandles(
  client: ApiClient,
  network: MarketNetwork,
  options: TokenSeriesOptions,
  now: string,
): Promise<CandlesOutcome> {
  const result = await fetchTokenOhlcvRange(client, {
    network,
    tokenAddress: options.tokenAddress,
    timeframe: options.timeframe,
    oldestWantedTs: windowStart(options.days, now),
    maxPages: MAX_TOKEN_CANDLE_PAGES,
  });

  const mapped = mapCandles(result.rows);

  return {
    observed: mapped.length > 0 ? present(mapped) : absent(emptyCandleReason(options.timeframe)),
    coverage: coverageOf(mapped, result.pages, result.stopReason, options),
    // The reader takes the `meta` block itself, which is the only part with anything to read.
    source: readTokenSeriesSource(result.meta),
  };
}

/** The sentence a token with too little history gets, which is a fact about it, not an error. */
function emptyCandleReason(timeframe: HistoryTimeframe): string {
  return (
    `This token returned no ${timeframe} candles for the requested window. A token whose pools ` +
    "are new, or whose most liquid pool has not traded recently, may have too little history to " +
    "fill a bucket yet."
  );
}
