/**
 * The one request handler behind both routes.
 *
 * ## Why there is one handler and two thin entries
 *
 * The two routes differ only in which bridge function they call. Writing the
 * validation of "is this deployment configured" twice would be two chances to
 * word the same refusal differently, and the copy would be the one that goes
 * stale. So the shared half is here, and each `api/*.ts` file supplies its route
 * function and nothing else.
 *
 * ## Why a missing key is a 503 with a sentence
 *
 * A deployment that has not been given `COINGECKO_API_KEY` is misconfigured, not
 * broken. A 500 with an empty body would be indistinguishable from a crash, and
 * a 200 would be worse still: an empty result set reads as "this pool does not
 * exist". The 503 says the bridge cannot read the market and names the variable,
 * which is the one fact an operator needs. It does not name a value, because
 * there is none.
 *
 * ## Why nothing is logged here
 *
 * The upstream error text can carry a request id and the URL, and the request URL
 * can carry the query a reader typed. Neither belongs in a log line this module
 * writes, and the response already tells the caller what happened. A failure that
 * needs investigating is reported by the sentence, not by a dump.
 */
import { createBridgeDeps } from "./config.js";
import type { MarketEnv } from "./config.js";
import { toBridgeRequest, toResponse } from "./http.js";
import { fail } from "./respond.js";
import type { BridgeDeps, BridgeRequest } from "./bridge.js";
import type { MarketResponse } from "./respond.js";

/** A bridge operation: validation, upstream read, and a decision. */
export type Route = (deps: BridgeDeps, request: BridgeRequest) => Promise<MarketResponse>;

/**
 * Handles one request for one route.
 *
 * The deps are built per invocation from the instance environment. Vercel keeps
 * the module instance warm, so the cache and the limiter inside them survive
 * across requests; a cold instance starts with none, which is why the cache is an
 * optimisation and never a correctness requirement.
 */
export async function handle(
  request: Request,
  route: Route,
  env: MarketEnv,
): Promise<Response> {
  const built = createBridgeDeps(env);
  if (!built.ok) return toResponse(fail(503, built.reason));

  try {
    return toResponse(await route(built.deps, toBridgeRequest(request)));
  } catch {
    // `route` maps upstream failures itself, so reaching here means something
    // outside that mapping broke. The sentence is fixed: an exception message is
    // not allowed to become the body, because it may quote a URL or a value.
    return toResponse(fail(500, "The market bridge failed while handling this request."));
  }
}
