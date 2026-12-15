/**
 * `GET /api/market/pool?network=solana&address=…`
 *
 * A Vercel Node.js function. Everything it does is delegate: the environment is
 * read here and nowhere else, and the decision about what to answer is made in
 * `application/market-api/`, which `tsc` typechecks and `vitest` drives. `api/` is
 * in `tsconfig.json`, and `check-arch.mjs`'s `api delegation` check refuses any
 * value import that does not resolve into `application/`, so a future edit cannot
 * quietly put logic in this file.
 *
 * The key is passed straight to the bridge, which passes it straight to the
 * client's auth header. It is never logged, never placed in the response, and
 * never named in an error.
 */
import { poolResponse } from "../../application/market-api/bridge.js";
import { handle } from "../../application/market-api/handler.js";

function handler(request: Request): Promise<Response> {
  return handle(request, poolResponse, process.env);
}

export default {
  fetch(request: Request): Promise<Response> {
    return handler(request);
  },
};
