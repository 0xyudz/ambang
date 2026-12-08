/**
 * `GET /api/market/pool?network=solana&address=…`
 *
 * A Vercel Node.js function. Everything it does is delegate: the environment is
 * read here and nowhere else, and the decision about what to answer is made in
 * `application/market-api/`, which `tsc` typechecks and `vitest` drives. This file
 * is not in the repository's `tsconfig` include list, so any logic written here
 * would be the one part of the product with no type check and no test.
 *
 * The key is passed straight to the bridge, which passes it straight to the
 * client's auth header. It is never logged, never placed in the response, and
 * never named in an error.
 */
import { poolResponse } from "../../application/market-api/bridge.js";
import { handle } from "../../application/market-api/handler.js";

export default function handler(request: Request): Promise<Response> {
  return handle(request, poolResponse, process.env);
}
