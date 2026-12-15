/**
 * `GET /api/market/liquidity?network=solana&address=…&dex=…`
 *
 * A Vercel Node.js function. Everything it does is delegate: the environment is read
 * here and nowhere else, and the decision about what to answer is made in
 * `application/market-api/`, which `tsc` typechecks and `vitest` drives.
 *
 * ## Why this is a separate route from `/api/market/pool`
 *
 * The detail read is bounded by construction and answers "what is this pool worth now".
 * This route answers "how did its depth get here", from a series the provider tracks for
 * two Solana DEXes only. Merging them would make every pool read pay for a series most
 * pools cannot have, and the detail record's completeness would vary with a fact about the
 * provider's coverage rather than about the pool.
 *
 * The key is passed straight to the bridge, which passes it straight to the client's auth
 * header. It is never logged, never placed in the response, and never named in an error.
 */
import { sharedFor } from "../../application/market-api/bridge.js";
import { liquidityResponse } from "../../application/market-api/bridge-liquidity.js";
import { handle } from "../../application/market-api/handler.js";

function handler(request: Request): Promise<Response> {
  return handle(request, (deps, parsed) => liquidityResponse(sharedFor(deps), parsed), process.env);
}

export default {
  fetch(request: Request): Promise<Response> {
    return handler(request);
  },
};
