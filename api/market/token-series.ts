/**
 * `GET /api/market/token-series?network=solana&address=…&timeframe=day|hour&days=…&trading_period=…`
 *
 * A Vercel Node.js function. Everything it does is delegate: the environment is read
 * here and nowhere else, and the decision about what to answer is made in
 * `application/market-api/`, which `tsc` typechecks and `vitest` drives.
 *
 * ## Why this is a separate route from `/api/market/history`
 *
 * That route answers "what did this pool do", attributed to the pool by construction. This
 * answers "what did this token do", and the candle half cannot be attributed to any pool at all:
 * the provider picks the most liquid one and does not name it. Serving both from one route would
 * produce a payload whose attribution sometimes exists and sometimes does not, and a surface
 * would have no way to tell which answer it had received. The separate route states the limit as
 * a field (`seriesPool: null` with `seriesPoolReason`).
 *
 * The key is passed straight to the bridge, which passes it straight to the client's auth
 * header. It is never logged, never placed in the response, and never named in an error.
 */
import { sharedForToken } from "../../application/market-api/bridge.js";
import { tokenSeriesResponse } from "../../application/market-api/bridge-token-series.js";
import { handle } from "../../application/market-api/handler.js";

function handler(request: Request): Promise<Response> {
  return handle(request, (deps, parsed) => tokenSeriesResponse(sharedForToken(deps), parsed), process.env);
}

export default {
  fetch(request: Request): Promise<Response> {
    return handler(request);
  },
};
