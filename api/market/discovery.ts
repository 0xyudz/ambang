/**
 * `GET /api/market/discovery?network=solana&list=top|megafilter&pages=…&sort=…`
 *
 * A Vercel Node.js function. Everything it does is delegate: the environment is
 * read here and nowhere else, and the decision about what to answer is made in
 * `application/market-api/`, which `tsc` typechecks and `vitest` drives. `api/` is
 * in `tsconfig.json`, and `check-arch.mjs`'s `api delegation` check refuses any
 * value import that does not resolve into `application/`, so a future edit cannot
 * quietly put logic in this file.
 *
 * The shape mirrors `feeds.ts`: the discovery operation takes the shared bridge
 * behaviour rather than the whole dep bundle, so the adapter between the two is
 * this one expression. Nothing here decides a status, a sentence, or which list to
 * read.
 *
 * The key is passed straight to the bridge, which passes it straight to the
 * client's auth header. It is never logged, never placed in the response, and
 * never named in an error.
 */
import { sharedFor } from "../../application/market-api/bridge.js";
import { discoveryResponse } from "../../application/market-api/bridge-discovery.js";
import { handle } from "../../application/market-api/handler.js";

function handler(request: Request): Promise<Response> {
  return handle(request, (deps, parsed) => discoveryResponse(sharedFor(deps), parsed), process.env);
}

export default {
  fetch(request: Request): Promise<Response> {
    return handler(request);
  },
};
