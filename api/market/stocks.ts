/**
 * `GET /api/market/stocks?network=solana`
 *
 * A Vercel Node.js function. Everything it does is delegate: the environment is read
 * here and nowhere else, and the decision about what to answer is made in
 * `application/market-api/`, which `tsc` typechecks and `vitest` drives. `api/` is in
 * `tsconfig.json`, and `check-arch.mjs`'s `api delegation` check refuses any value
 * import that does not resolve into `application/`, so a future edit cannot quietly put
 * logic in this file.
 *
 * The shape mirrors `feeds.ts` and `discovery.ts`: the catalogue operation takes the
 * shared bridge behaviour rather than the whole dep bundle, so the adapter between the
 * two shapes is this one expression. Nothing here decides a status, a sentence, or which
 * issuer to read.
 *
 * The key is passed straight to the bridge, which passes it straight to the client's
 * auth header. It is never logged, never placed in the response, and never named in an
 * error.
 *
 * ## Why this route declares a longer `maxDuration` than the others
 *
 * Building the catalogue costs 35 metered upstream reads — one issuer list plus one read
 * per issuer — and the bridge's own limiter paces them at two per second. Measured cold,
 * that is 17.6s, against a platform default that can be 10s. The declaration lives in
 * `vercel.json` under `functions` rather than as an exported `config` here, because a
 * value export in `api/` is what the architecture check refuses: this file delegates and
 * decides nothing, including how long it may run. After the first read the answer is
 * cached for an hour and the route returns in ~2.6s, so the longer budget is paid once
 * per instance per hour and only when a reader actually asks for a lane.
 */
import { sharedFor } from "../../application/market-api/bridge.js";
import { stocksResponse } from "../../application/market-api/bridge-stocks.js";
import { handle } from "../../application/market-api/handler.js";

function handler(request: Request): Promise<Response> {
  return handle(request, (deps, parsed) => stocksResponse(sharedFor(deps), parsed), process.env);
}

export default {
  fetch(request: Request): Promise<Response> {
    return handler(request);
  },
};
