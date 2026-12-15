/**
 * The bridge's historical-read operation.
 *
 * ## Why this is a bridge operation and not a detail-read option
 *
 * The detail read carries a fixed window — roughly 48 hours of hourly candles and
 * 24 hours of trades — because that is what a first look at a pool needs and what
 * keeps one Discover click inside a metered budget. A historical question is a
 * different question with a different cost: a caller who asks for a year of daily
 * candles is asking for up to twenty upstream calls. Putting that behind a query
 * parameter on the detail route would mean one route whose cost depends on a
 * parameter nobody reads, which is exactly how a quota disappears.
 *
 * So it is its own route with its own bounds, and the bounds are validated here
 * before any upstream call is made.
 *
 * ## Why the coverage object is not optional in the payload
 *
 * Measured: a `day` request on a deep pool returned 183 rows spanning 182 days and
 * paged further back; a pool created hours ago returned **one** row. Both are
 * real answers, and a payload that carried only the candles would make them look
 * the same. `coverage` states the requested window, the achieved span and the
 * loop's stop reason, so "one candle" and "a year of candles" cannot be confused
 * and a truncated read cannot look complete.
 *
 * ## Why a failed trade read does not fail the response
 *
 * The candle series is the module's subject. `trades/range` is an Analyst-plan
 * endpoint, so a Basic key fails it while succeeding at OHLCV — and losing the
 * candles because the tape was unavailable would answer a question the caller did
 * not ask. The failure travels in `tradesReason` beside an `absent` trade list, so
 * the surface prints why rather than printing nothing.
 */
import type { MarketResponse } from "./respond.js";
import type { BridgeRequest, BridgeShared } from "./bridge-shared.js";
import { fail, ok } from "./respond.js";
import {
  checkDays,
  checkMethod,
  checkNetwork,
  checkPoolAddress,
  checkTimeframe,
  collect,
} from "./validate.js";
import type { Checked, CheckedTimeframe, SupportedNetwork } from "./validate.js";
import { fetchMarketHistory } from "../fetch-market-history.js";

/** A history request that passed every check. */
type HistoryTarget = {
  readonly network: SupportedNetwork;
  readonly address: string;
  readonly timeframe: CheckedTimeframe;
  readonly days: number;
};

/**
 * `GET /api/market/history?network=solana&address=…&timeframe=day|hour&days=…`
 *
 * Candles and trades over the requested window, with the coverage actually
 * achieved stated beside them. Never cached: a history window is a measurement of
 * a moment, and replaying it would assert a coverage claim about a span that has
 * since grown.
 */
export async function historyResponse(
  shared: BridgeShared,
  request: BridgeRequest,
): Promise<MarketResponse> {
  const target = validateHistory(request);
  if (!target.ok) return fail(target.status, target.error);

  const { network, address, timeframe, days } = target.value;
  const key = `history:${network}:${address}:${timeframe}:${String(days)}`;

  try {
    const result = await shared.join(key, () =>
      fetchMarketHistory(shared.clientDeps(network), {
        poolAddress: address,
        timeframe,
        days,
      }),
    );
    return ok(result, "live");
  } catch (error) {
    return shared.upstreamFailure(error);
  }
}

/** The method and four parameters a history request must satisfy, in order. */
function validateHistory(request: BridgeRequest): Checked<HistoryTarget> {
  const checked = collect([
    checkMethod(request.method),
    checkNetwork(request.query.network ?? null),
    checkPoolAddress(request.query.address ?? null),
    checkTimeframe(request.query.timeframe ?? null),
    checkDays(request.query.days ?? null),
  ]);
  if (!checked.ok) return checked;

  const [, network, address, timeframe, days] = checked.value;

  return { ok: true, value: { network, address, timeframe, days } };
}
