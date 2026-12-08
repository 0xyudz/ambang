/**
 * The two links that lead into Intelligence, and the one that leads back out.
 *
 * ## Why Intelligence needs two entry links and not one
 *
 * A reader can arrive from two places with two different amounts of information:
 *
 *   - from a pool's page or the Planner landing page, knowing **which pool** they want to
 *     research but not yet having configured a position;
 *   - from a result, knowing the **whole position** that was just run.
 *
 * Those are different links because the second can open the stability and rolling screens
 * on the reader's own width, and the first cannot. A single link shape would have to drop
 * one of the two facts, and the fact it dropped would be invisible in the address bar.
 *
 * ## Why the position link is built by the result page's writer
 *
 * `resultQuery` is the function that writes the seven keys `parsePositionQuery` reads. If
 * this module wrote its own template, a renamed key would produce an Intelligence page that
 * silently could not open the two screens it exists to point at — and both files would look
 * correct on their own. The writer and the reader stay together.
 *
 * ## Why there is no `?view=` parameter
 *
 * Basic and Advanced are a disclosure control, not a fact about the pool. Putting the view
 * in the URL would make two links to the same pool render differently for a reader who did
 * not write either of them.
 */
import { resultQuery } from "../result/result-params.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/** `#/intelligence`, or the same page with a pool selected. */
export function intelligenceHref(pool: string | null): string {
  if (pool === null) return "#/intelligence";
  return `#/intelligence?pool=${encodeURIComponent(pool)}`;
}

/**
 * `#/intelligence` carrying a position the reader already configured.
 *
 * The result screen uses this, so the two analysis doors Intelligence offers open on the
 * width the reader chose rather than on the product's default.
 */
export function intelligencePositionHref(request: {
  readonly pool: string;
  readonly date: string;
  readonly params: SimParams;
}): string {
  return `#/intelligence?${resultQuery(request)}`;
}
