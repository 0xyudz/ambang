/**
 * The tape half of a token series.
 *
 * ## Why this is its own module
 *
 * The candle series is the subject of a token read; the tape is corroboration. That difference is
 * load-bearing at exactly one point — a failed tape read must not remove the candles — so the
 * failure handling lives here, where it cannot be forgotten by the caller and cannot swallow a
 * candle error by accident. Same split as `market-history-trades.ts`, for the same reason.
 *
 * ## What a token tape is, and is not
 *
 * It is every trade **across every pool** that touches the token, within the provider's lookback
 * window. It is not one venue's tape, and it is not a tape that can be attributed to the pool the
 * reader arrived from. What it *does* carry that the candle series does not is `pool_address` and
 * `pool_dex` on every row, so the tape is attributable row by row.
 *
 * ## Why the provider's `kind` is not read
 *
 * Measured live on the USDC tape: four of eight rows had `from_token_address === USDC` and
 * `kind === "buy"`. `kind` is relative to the *pool's* base token, so reading it would report a
 * wallet selling USDC as a purchase of USDC — half the tape, backwards. `mapTokenTrades` derives
 * direction from the two addresses instead. This module never touches `kind`.
 *
 * ## Why the lookback is a named set rather than a day count
 *
 * Measured: `trading_period=30d` returns 300 rows, `90d` returns
 * `400 "Invalid trading_period. Allowed values: 1d, 7d, 30d"`. The endpoint has no `days`
 * parameter, so a caller asking for "the last 90 days of trades" cannot be served — and silently
 * answering with 30 days would misstate the window. The set is declared in the adapter and
 * surfaced here so the refusal is a 400 naming the three, not a shorter tape presented as the
 * requested one.
 */
import type { ApiClient } from "../adapters/coingecko/client.js";
import { getTokenTradesRecent } from "../adapters/coingecko/endpoints/token-history.js";
import type { TokenTradingPeriod } from "../adapters/coingecko/endpoints/token-history.js";
import { readNextCursor, readTradeRows } from "../adapters/coingecko/mappers/market-trades.js";
import { mapTokenTrades } from "../adapters/coingecko/mappers/token-trade.js";
import { absent, present } from "../core/market/observed.js";
import type { MarketNetwork, Observed, TokenTrade } from "../core/types/market-data.js";

/** Pages of token-tape rows a read will fetch. Each page is one metered call. */
export const MAX_TOKEN_TAPE_PAGES = 3;
/** Rows per page. 300 is the endpoint's documented and measured maximum. */
export const TOKEN_TAPE_PAGE_SIZE = 300;

/**
 * Why the tape walk stopped.
 *
 * ## Why this is not `OhlcvStopReason`
 *
 * The candle union carries `target-reached`, which a tape can never produce: a tape is a
 * *window* named by `tradingPeriod`, not a span walked back to a start instant. Reusing that
 * union would put a value in the type that no code path can return, and a reader would have to
 * work out that it was unreachable.
 *
 * ## Why the distinction is load-bearing
 *
 * Measured live: SOL, USDC and PREDICT each returned **exactly 900 rows** — three pages of 300 —
 * which is the ceiling, not the end of the tape. Without this field a surface prints "900 trades
 * over 7d" for a window that has more, which is the same overclaim the candle `stopReason`
 * exists to prevent. `pages` alone cannot say it: a reader would have to know the ceiling to
 * interpret it, and the panel does not show `pages`.
 *
 * `failed` is here rather than implied by `reason !== null` so the field is total — a caller
 * never has to ask "and what if the walk threw".
 */
export type TapeStopReason = "exhausted" | "no-progress" | "page-ceiling" | "failed";

/**
 * What a tape read produced.
 *
 * ## Why the failure is a field and not a throw
 *
 * The candles are the module's subject. A plan that does not include the token trades endpoint
 * fails it while succeeding at OHLCV, and "the plan does not include this" is a different finding
 * from "the token did not trade". Losing the candles because the tape was unavailable would
 * answer a question the caller did not ask.
 *
 * `reason` is `null` only when the tape was read. It is never `""`: an empty reason would be a
 * failure that says nothing.
 */
export type TokenTapeOutcome = {
  readonly trades: Observed<readonly TokenTrade[]>;
  /** The read failure, when there was one. `null` when the tape was read. */
  readonly reason: string | null;
  /** Rows the mapper dropped because they carried no usable timestamp. */
  readonly dropped: number;
  readonly pages: number;
  /**
   * Why the walk stopped. `page-ceiling` means rows exist beyond those returned, so the tape is
   * the most recent `pages` pages of the window rather than all of it.
   */
  readonly stopReason: TapeStopReason;
  /** The lookback actually asked for, echoed so a label cannot drift from the request. */
  readonly tradingPeriod: TokenTradingPeriod | null;
};

export type TokenTapeRequest = {
  readonly client: ApiClient;
  readonly network: MarketNetwork;
  /** Raw on-chain token address. The side direction is computed against it. */
  readonly tokenAddress: string;
  readonly tradingPeriod?: TokenTradingPeriod;
};

/**
 * Reads the token tape, or reports why it could not be read.
 *
 * Never throws: the caller's candle series must survive an unavailable tape.
 */
export async function readTokenTape(request: TokenTapeRequest): Promise<TokenTapeOutcome> {
  const tradingPeriod = request.tradingPeriod ?? null;

  try {
    const walked = await walkTape(request);
    return {
      trades: observedTrades(walked.trades, walked.dropped),
      reason: null,
      dropped: walked.dropped,
      pages: walked.pages,
      stopReason: walked.stopReason,
      tradingPeriod,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      trades: absent(`Could not read the token's trade tape: ${detail}`),
      reason: detail,
      dropped: 0,
      pages: 0,
      stopReason: "failed",
      tradingPeriod,
    };
  }
}

type WalkedTape = {
  readonly trades: readonly TokenTrade[];
  readonly dropped: number;
  readonly pages: number;
  readonly stopReason: TapeStopReason;
};

/**
 * Walks pages until the cursor runs out, a page comes back empty, or the ceiling is reached.
 *
 * The three stops are reported separately because they mean different things. `exhausted` and
 * `no-progress` are ends of the tape; `page-ceiling` is not — it means rows exist beyond the ones
 * returned, and a surface that printed the count without it would present a truncated tape as the
 * whole window. Measured live: all three probe tokens returned exactly 900 rows, so the ceiling is
 * reached routinely on any actively traded asset and is not a rare edge.
 */
async function walkTape(request: TokenTapeRequest): Promise<WalkedTape> {
  const trades: TokenTrade[] = [];
  let dropped = 0;
  let pages = 0;
  let cursor: string | null = null;

  while (pages < MAX_TOKEN_TAPE_PAGES) {
    const body = await fetchTapePage(request, cursor);
    pages += 1;

    const mapped = mapTokenTrades(readTradeRows(body), request.tokenAddress);
    trades.push(...mapped.trades);
    dropped += mapped.dropped;

    const next = readNextCursor(body);
    // An empty page also stops the walk: a response with neither rows nor a cursor would
    // otherwise re-request the same page until the ceiling.
    if (next === null) return { trades, dropped, pages, stopReason: "exhausted" };
    if (mapped.trades.length === 0) return { trades, dropped, pages, stopReason: "no-progress" };
    cursor = next;
  }

  return { trades, dropped, pages, stopReason: "page-ceiling" };
}

async function fetchTapePage(
  request: TokenTapeRequest,
  cursor: string | null,
): Promise<{ readonly data: readonly unknown[]; readonly meta?: { readonly next_cursor?: string | null } }> {
  const result = await getTokenTradesRecent(request.client, request.network, request.tokenAddress, {
    perPage: TOKEN_TAPE_PAGE_SIZE,
    cursor,
    ...(request.tradingPeriod === undefined ? {} : { tradingPeriod: request.tradingPeriod }),
  });

  if (!result.ok) {
    throw new Error(
      `readTokenTape: request failed with status ${String(result.status)}: ${result.error}`,
    );
  }

  return result.data;
}

/**
 * Present when the token traded, absent with a reason when it did not.
 *
 * The reason distinguishes the two facts a reader must not confuse: a token with no trades in the
 * window (a real answer about the token) and a window that was never read (handled by `reason`).
 */
function observedTrades(
  trades: readonly TokenTrade[],
  dropped: number,
): Observed<readonly TokenTrade[]> {
  if (trades.length > 0) return present(trades);

  if (dropped > 0) {
    return absent(
      `All ${String(dropped)} trade row(s) in this window were unreadable — none carried a usable ` +
        "timestamp. That is a fact about the response, not about the token's activity.",
    );
  }

  return absent(
    "No trades were returned for this token in the provider's lookback window. That is a fact " +
      "about this token's activity across every pool, not a failure to read it.",
  );
}
