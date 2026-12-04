/**
 * The parameters a screen runs: the link's own, or the product's defaults.
 *
 * ## Why this is one function and not a copy per page
 *
 * `#/result`, `#/stability` and `#/rolling` ask the engine the same question about the
 * same seven values, and each used to decide "link or default" for itself. Two of
 * them decided it identically and the third did not decide at all — it refused a
 * link that named no position, so the nav's own `#/result` rendered an error while
 * the two screens beside it rendered numbers from the same click.
 *
 * The difference between the two paths is only where the four typed values come
 * from. Both end in `buildParams`, so the gas price, the manual-deposit fraction
 * and the model choice are decided once, in the configurator's own builder.
 *
 * ## Why `null` is a real answer
 *
 * A venue with no recorded and no typical fee tier leaves the fee empty rather than
 * inventing one, and `buildParams` then reports that it cannot build a position. An
 * analysis that silently assumed a zero-fee pool would be answering a different
 * question, so each page turns this `null` into its own sentence.
 */
import { defaultPosition } from "./position-defaults.js";
import { resultParams } from "../result/result-params.js";
import type { SimulationRequest } from "../result/result-params.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export function positionParams(
  snapshot: Snapshot,
  request: SimulationRequest | null,
): SimParams | null {
  if (request === null) return defaultPosition(snapshot);

  return resultParams(request, snapshot.pool.type);
}
