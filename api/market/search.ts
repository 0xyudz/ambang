/**
 * `GET /api/market/search?network=solana&q=…&pages=…`
 *
 * A Vercel Node.js function, and the same delegation as `pool.ts`: the
 * environment is read here, the answer is decided in `application/market-api/`.
 *
 * Search is never cached. Its result is a page-bounded window, so replaying it
 * to a later caller would assert a completeness verdict about a moment that has
 * passed. See `bridge.ts`.
 */
import { searchResponse } from "../../application/market-api/bridge.js";
import { handle } from "../../application/market-api/handler.js";

export default function handler(request: Request): Promise<Response> {
  return handle(request, searchResponse, process.env);
}
