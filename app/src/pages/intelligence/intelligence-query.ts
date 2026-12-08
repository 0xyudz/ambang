/**
 * The link Intelligence accepts: a pool, optionally with a whole position attached.
 *
 * ## Why Intelligence reads its own locator and delegates the rest
 *
 * Intelligence needs a **pool** to talk about, and it needs a **position** only to open the two
 * analysis screens on the reader's own width. Those are different requirements from the result
 * page's, which cannot say anything at all without all seven keys.
 *
 * So this reader takes the pool itself — exactly the locator `parseRoute` already reads for
 * `#/size?pool=…` — and hands everything else to `parsePositionQuery`, the one reader the three
 * position screens share. It does not re-read `size`, `width`, `lookback`, `fee` or `costs`, so
 * there is no second opinion about what a legal position link is.
 *
 * ## Why a pool with no date is not a refusal here
 *
 * `#/intelligence?pool=…` is the link Discover, a pool's own page and the Planner landing page
 * all emit. It means "this pool, on its newest snapshot", which is the rule `newestForPool`
 * applies everywhere else. A reader arriving from a pool page therefore lands on a real pool
 * rather than on a sentence about a malformed link.
 *
 * ## Why a position-shaped query is still checked
 *
 * A link that names a pool *and* a date is claiming to carry a position. If one of its keys is
 * wrong, the reader's analysis doors would open on a different position from the one the link
 * described, so the problem is reported rather than swallowed. The page still renders: the pool
 * is known, and only the position is unusable.
 */
import { parsePositionQuery } from "../position/position-link.js";
import type { SimulationRequest } from "../result/result-params.js";

export type IntelligenceQuery = {
  /** The pool the link names, or `null` for the newest in the catalogue. */
  readonly pool: string | null;
  /** The position the link named, or `null` when it named only a pool. */
  readonly request: SimulationRequest | null;
  /** Why a position-shaped query could not be read, or `null`. */
  readonly problem: string | null;
};

export function parseIntelligenceQuery(query: string): IntelligenceQuery {
  const search = new URLSearchParams(query);
  const pool = search.get("pool")?.trim() ?? "";
  if (pool === "") return { pool: null, request: null, problem: null };

  // A pool with no date is a locator, not a position. Intelligence can work from it, and the
  // destination screens resolve the same newest-snapshot rule the rest of the app uses.
  if ((search.get("date")?.trim() ?? "") === "") return { pool, request: null, problem: null };

  const parsed = parsePositionQuery(query);
  if (!parsed.ok) return { pool, request: null, problem: parsed.reason };

  return { pool, request: parsed.request, problem: null };
}
