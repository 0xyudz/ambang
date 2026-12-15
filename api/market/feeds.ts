/**
 * `GET /api/market/feeds?network=solana&feed=new|trending&pages=…&duration=…`
 *
 * A Vercel Node.js function. Everything it does is delegate: the environment is
 * read here and nowhere else, and the decision about what to answer is made in
 * `application/market-api/`, which `tsc` typechecks and `vitest` drives. `api/` is
 * in `tsconfig.json`, and `check-arch.mjs`'s `api delegation` check refuses any
 * value import that does not resolve into `application/`, so a future edit cannot
 * quietly put logic in this file.
 *
 * ## Why `sharedFor` is called here
 *
 * `handle` builds the deps from the environment and hands them to a route shaped
 * `(deps, request)`. The feed operation takes the shared behaviour instead of the
 * whole dep bundle, so the adapter between the two shapes is this one expression.
 * It is a call and not a rule: nothing here decides a status, a sentence or which
 * feed to read.
 *
 * The key is passed straight to the bridge, which passes it straight to the
 * client's auth header. It is never logged, never placed in the response, and
 * never named in an error.
 */
import { sharedFor } from "../../application/market-api/bridge.js";
import { feedsResponse } from "../../application/market-api/bridge-feeds.js";
import { handle } from "../../application/market-api/handler.js";

function handler(request: Request): Promise<Response> {
  return handle(request, (deps, parsed) => feedsResponse(sharedFor(deps), parsed), process.env);
}

export default {
  fetch(request: Request): Promise<Response> {
    return handler(request);
  },
};
