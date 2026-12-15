/**
 * The bridge's token-series operation.
 *
 * ## Why this is its own route, and not a mode of the pool history route
 *
 * `/api/market/history` answers "what did **this pool** do". This answers "what did **this
 * token** do", and the two are different series that must not be swapped for one another:
 *
 *   - The token candles come from whichever pool CoinGecko judged the token's most liquid, and
 *     the response **does not name it**. A pool history read is attributed to the pool by
 *     construction; a token read cannot be attributed at all.
 *   - The token tape is aggregated **across every pool** and carries `pool_address`/`pool_dex`
 *     per row. A pool tape is one venue; this is the whole market for the asset.
 *
 * Serving this from the history route behind a `token=` flag would mean one route whose payload
 * sometimes names a venue and sometimes cannot, and the surface would have no way to tell which
 * answer it had. So the route is separate, and the payload states the limit as a field
 * (`seriesPool: null` beside `seriesPoolReason`) rather than leaving it to be inferred.
 *
 * ## Why the cost is bounded here rather than trusted
 *
 * A read is up to `MAX_TOKEN_CANDLE_PAGES` candle calls plus `MAX_TOKEN_TAPE_PAGES` tape calls,
 * and `days` is clamped before any of them. That is the same quota rule the history route
 * follows: a caller-visible number that multiplies metered calls is checked, not forwarded.
 *
 * ## Why the trading period is validated here
 *
 * `trading_period` is a closed set (`1d|7d|30d`). Measured: `90d` returns
 * `400 "Invalid trading_period. Allowed values: 1d, 7d, 30d"`. Refusing it in validation means
 * the caller gets a 400 naming the accepted values instead of a metered call that fails, and it
 * keeps the adapter's own constant as the single declaration of what the endpoint accepts.
 *
 * ## Why this is never cached
 *
 * A series is a measurement of a moment, and a token's tape grows continuously. A replayed copy
 * served under a `live` label would assert a window about a span that has since changed. Same
 * rule the history and liquidity routes follow.
 */
import type { MarketResponse } from "./respond.js";
import type { BridgeRequest, BridgeShared } from "./bridge-shared.js";
import { fail, ok } from "./respond.js";
import {
  checkDays,
  checkMethod,
  checkNetwork,
  checkTimeframe,
  checkTokenAddress,
  checkTradingPeriod,
  collect,
} from "./validate.js";
import type { Checked, CheckedTimeframe, SupportedNetwork } from "./validate.js";
import type { TokenTradingPeriod } from "../../adapters/coingecko/endpoints/token-history.js";
import { fetchTokenSeries } from "../fetch-token-series.js";
import type { TokenSeries } from "../fetch-token-series.js";

/** A token-series request that passed every check. */
type TokenSeriesTarget = {
  readonly network: SupportedNetwork;
  readonly tokenAddress: string;
  readonly timeframe: CheckedTimeframe;
  readonly days: number;
  readonly tradingPeriod: TokenTradingPeriod | undefined;
};

/**
 * `GET /api/market/token-series?network=solana&address=…&timeframe=day|hour&days=…&trading_period=…`
 *
 * One token's candles across every pool, plus its recent cross-venue tape.
 *
 * The `address` parameter is the **token**, not a pool. It is the same parameter name the other
 * routes use for their subject so the client door stays uniform, and the validator's sentence is
 * what tells a caller which kind of address a given route expects.
 */
export async function tokenSeriesResponse(
  shared: BridgeShared,
  request: BridgeRequest,
): Promise<MarketResponse> {
  const target = validateTokenSeries(request);
  if (!target.ok) return fail(target.status, target.error);

  const { network, tokenAddress, timeframe, days, tradingPeriod } = target.value;
  const key = `token-series:${network}:${tokenAddress}:${timeframe}:${String(days)}:${tradingPeriod ?? ""}`;

  try {
    const series: TokenSeries = await shared.join(key, () =>
      fetchTokenSeries(shared.clientDeps(network), {
        tokenAddress,
        timeframe,
        days,
        ...(tradingPeriod === undefined ? {} : { tradingPeriod }),
      }),
    );
    return ok(series, "live");
  } catch (error) {
    return shared.upstreamFailure(error);
  }
}

/** The method and five parameters a token-series request must satisfy, in order. */
function validateTokenSeries(request: BridgeRequest): Checked<TokenSeriesTarget> {
  const required = collect([
    checkMethod(request.method),
    checkNetwork(request.query.network ?? null),
    checkTokenAddress(request.query.address ?? null),
    checkTimeframe(request.query.timeframe ?? null),
    checkDays(request.query.days ?? null),
  ]);
  if (!required.ok) return required;

  const [, network, tokenAddress, timeframe, days] = required.value;
  const tradingPeriod = checkTradingPeriod(request.query.trading_period ?? null);
  if (!tradingPeriod.ok) return tradingPeriod;

  return {
    ok: true,
    value: { network, tokenAddress, timeframe, days, tradingPeriod: tradingPeriod.value },
  };
}
