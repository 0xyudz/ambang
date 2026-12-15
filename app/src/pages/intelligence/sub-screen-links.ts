/**
 * The four Intelligence sub-screens, and the links into them.
 *
 * ## Why one table and not four hand-written link builders
 *
 * Each of the four is addressed exactly like the landing page: `?pool=…`, optionally with a
 * whole position attached. That is one shape, so it is one function. A per-screen template
 * would let one of them forget `encodeURIComponent` — and a Solana address contains no
 * character that needs escaping, so the bug would never show up on a real pool and would
 * surface the first time somebody pasted something that did.
 *
 * ## Why the position is carried at all
 *
 * Fee Quality and Volume by Price both need a position to be about: the fee audit compares
 * two fees for *one band*, and the volume histogram is read against *one band*. A reader who
 * arrives from a result already has one. A reader who arrives from the landing page does not,
 * and the screen says so rather than inventing a size.
 */
import { resultQuery } from "../result/result-params.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/** The four sub-screens, by the route name each one has. */
export type SubScreen =
  | "intelligence-concentration"
  | "intelligence-fees"
  | "intelligence-volume"
  | "intelligence-coverage";

/**
 * `#/<screen>?pool=…`, or the bare screen when no pool is named.
 *
 * The bare form is a real entry point: the rail links to `#/intelligence` with no pool, and a
 * reader who then picks one of the four cards gets a link with a pool on it. A link with no
 * pool is not an error — the screen renders the same "pick a pool" state the landing page
 * does, from the same component.
 */
export function subScreenHref(screen: SubScreen, pool: string | null): string {
  if (pool === null) return `#/${screen}`;

  return `#/${screen}?pool=${encodeURIComponent(pool)}`;
}

/**
 * The same screen, carrying a position the reader already configured.
 *
 * Used by the result screen and by the landing page's own doors, so the two screens that need
 * a band open on the reader's band rather than on a default the product picked.
 */
export function subScreenPositionHref(
  screen: SubScreen,
  request: {
    readonly pool: string;
    readonly date: string;
    readonly params: SimParams;
  },
): string {
  return `#/${screen}?${resultQuery(request)}`;
}

/**
 * The href a dashboard card's door uses: the position when there is one, the pool otherwise.
 *
 * ## Why the two forms are chosen here and not at each door
 *
 * Four cards on the Intelligence dashboard link into these four screens, and each of them had to
 * answer the same question — does this reader arrive with a band or not? Four copies of that
 * branch is four chances for one card to emit `?pool=…` while its neighbour carries the position,
 * and the reader would find one sub-screen open on their own range and the next on a default they
 * never chose.
 *
 * A `null` position is not a missing value: a venue with no recorded and no typical fee tier
 * cannot produce one, and the bare link is then the honest one. The destination resolves its own
 * default and says which it used.
 */
export function subScreenDoorHref(
  screen: SubScreen,
  pool: string,
  position: {
    readonly pool: string;
    readonly date: string;
    readonly params: SimParams;
  } | null,
): string {
  return position === null ? subScreenHref(screen, pool) : subScreenPositionHref(screen, position);
}
