/**
 * `GET /api/market/history?network=solana&address=…&timeframe=day|hour&days=…`
 *
 * A Vercel Node.js function. Everything it does is delegate: the environment is
 * read here and nowhere else, and the decision about what to answer is made in
 * `application/market-api/`, which `tsc` typechecks and `vitest` drives. `api/` is
 * in `tsconfig.json`, and `check-arch.mjs`'s `api delegation` check refuses any
 * value import that does not resolve into `application/`, so a future edit cannot
 * quietly put logic in this file.
 *
 * ## Why this is a separate route from `/api/market/pool`
 *
 * They have different costs. The detail read is bounded by construction; this one
 * pages backwards through OHLCV and the trade tape, so a single request can be
 * twenty upstream calls. One route whose cost depends on a query parameter nobody
 * reads is how a shared monthly quota disappears, so the expensive read is its own
 * route with its own bounds.
 *
 * The key is passed straight to the bridge, which passes it straight to the
 * client's auth header. It is never logged, never placed in the response, and
 * never named in an error.
 */
import { sharedFor } from "../../application/market-api/bridge.js";
import { historyResponse } from "../../application/market-api/bridge-history.js";
import { handle } from "../../application/market-api/handler.js";

function handler(request: Request): Promise<Response> {
  return handle(request, (deps, parsed) => historyResponse(sharedFor(deps), parsed), process.env);
}

export default {
  fetch(request: Request): Promise<Response> {
    return handler(request);
  },
};
