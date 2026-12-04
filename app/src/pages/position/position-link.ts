/**
 * A link that names a position, read the same way on every screen that needs one.
 *
 * ## Why three screens share one reader
 *
 * `#/result`, `#/stability` and `#/rolling` all ask the same engine about the same
 * seven parameters, so all three carry the same query keys in the same units. Three
 * parsers would be three opinions about what is legal, and they would drift: one
 * screen would accept a fee tier another refused, and the difference would show up
 * only on a hand-edited link. So every one of them calls `parseResultQuery`, which
 * reads each field through the configurator's own reader and therefore through the
 * engine's own clamp.
 *
 * ## Why a bare route is not a bad link
 *
 * The nav links to `#/stability` and `#/rolling` with nothing after them, and that is a
 * legitimate entry point: a reader who wants to see the shape before choosing a
 * position. A blank query means "the newest snapshot, at the product's default
 * position", which is what the configurator would have offered. Only a link that
 * *names* something unusable is refused, and `parseResultQuery` is what decides
 * that — including the case of a link that names a pool but no date, which it
 * refuses because the grid would then have to guess which snapshot was meant.
 */
import { parseResultQuery, resultQuery } from "../result/result-params.js";
import type { SimulationRequest } from "../result/result-params.js";
import type { SnapshotRef } from "./catalogue-lookup.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

export type PositionLink =
  | { readonly ok: true; readonly request: SimulationRequest | null }
  | { readonly ok: false; readonly reason: string };

export function parsePositionQuery(query: string): PositionLink {
  // A blank query is the nav's own href, not a truncated result link.
  if (query.trim() === "") return { ok: true, request: null };

  const parsed = parseResultQuery(query);
  if (!parsed.ok) return parsed;

  return { ok: true, request: parsed.request };
}

/**
 * The pair a position request names, or `null` when it names none.
 *
 * `parsePositionQuery` answers `request: null` for a blank query — the nav's own
 * href — and every screen that loads a snapshot needs that as a `SnapshotRef`. It
 * is written here rather than in each page because three pages need it, and the
 * distinction it preserves is the one the bug turned on: "names nothing" is not
 * "names something unusable".
 */
export function requestRef(request: SimulationRequest | null): SnapshotRef | null {
  if (request === null) return null;
  return { pool: request.pool, date: request.date };
}

/**
 * The href that opens `route` for a position the result page already ran.
 *
 * Built from `resultQuery` rather than from a template here, so a key renamed in
 * the result page's writer is renamed for every reader at once. The route is a
 * parameter because the three screens differ only in their prefix.
 */
export function positionHref(
  route: "stability" | "rolling",
  request: {
    readonly pool: string;
    readonly date: string;
    readonly params: SimParams;
  },
): string {
  return `#/${route}?${resultQuery(request)}`;
}
