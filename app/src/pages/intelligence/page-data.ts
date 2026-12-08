/**
 * The two pure decisions the Intelligence page makes, kept out of the component.
 *
 * ## Why the page's link cannot be built from the pool alone
 *
 * The two analysis doors need a whole position: the pool, the date, and the seven parameters
 * the analysis will re-run. A page that had only a pool would have to emit `#/stability?pool=…`,
 * and that link is refused by its own destination — the analysis screens read a position through
 * `parsePositionQuery`, which requires all seven keys and says so in a sentence about a malformed
 * link. A reader who clicked the only door would meet an error describing a mistake they had not
 * made. So the door carries a position, and this module is where that position is decided.
 *
 * ## Why the parameters come from the product's own position builder
 *
 * `positionParams` is the function the three position screens already use, and with no request
 * it calls `defaultPosition` — the configurator's own builder. Going through it means the door
 * opens on the position the destination would have chosen for itself, rather than on a second set
 * of defaults that would drift from the first. A venue with no known fee tier leaves the position
 * unbuildable, and `null` then means the doors link bare, which the destination also handles.
 *
 * ## Why the link's own position wins when there is one
 *
 * A result screen hands this page the exact position it just ran. `positionParams` uses it as-is
 * instead of re-deriving the defaults, which would open the analysis on a different width from the
 * one the reader is looking at — and the two screens would then disagree about which position they
 * are discussing.
 */
import { positionParams } from "../position/position-params.js";
import type { AnalysisPosition } from "./intelligence-steps.js";
import type { SimulationRequest } from "../result/result-params.js";
import type { Snapshot, SnapshotIndexEntry } from "../../../../core/types/snapshot.js";

/**
 * The position the two analysis doors will open on, or `null` when there is none to build.
 *
 * `null` is a real answer: a venue with no recorded and no typical fee tier cannot produce a
 * position, and the doors then link bare so the destination resolves its own default or reports
 * the missing fee itself.
 */
export function parseAnalysisPosition(
  entry: SnapshotIndexEntry,
  snapshot: Snapshot,
  request: SimulationRequest | null,
): AnalysisPosition | null {
  const params = positionParams(snapshot, request);
  if (params === null) return null;

  return { pool: entry.pool, date: entry.date, params };
}
