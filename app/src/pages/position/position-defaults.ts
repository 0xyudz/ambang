/**
 * The position an analysis link means when it names none.
 *
 * ## Why the defaults are built by the form's own builder
 *
 * `buildParams` is what the configurator calls, and it is where the gas price, the
 * manual-deposit fraction and the model choice are decided. Constructing a
 * `SimParams` literal here would be a second copy of those three decisions, and the
 * copy that drifts is always the one on the screen nobody opened that day. So the
 * defaults go through the same function, and a change to the product's deposit
 * assumption reaches every screen at once.
 *
 * ## Why the fee is resolved at read time
 *
 * The committed snapshots record `feeTier: null` — the API reported nothing for
 * every Solana pool sampled — and that `null` sits inside the hashed payload, so it
 * is frozen evidence that must not be rewritten. `prefillFeeTier` walks the same
 * three-step chain the configurator uses, so the default here and the field there
 * cannot disagree about which tier a venue typically charges.
 *
 * A snapshot whose venue has no configured tier leaves the field empty rather than
 * inventing a number, and this function then reports that it cannot build a
 * position: an analysis that silently assumed a zero-fee pool would be answering a
 * different question.
 */
import { prefillFeeTier } from "../../state/fee-prefill.js";
import { buildParams, modelFor } from "../configurator/param-fields.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export const DEFAULT_SIZE_USD = 1000;
export const DEFAULT_WIDTH_PCT = 10;
export const DEFAULT_LOOKBACK_DAYS = 90;

/**
 * The product's default position for a snapshot, or `null` when the venue has no
 * known fee tier and the user has to supply one.
 */
export function defaultPosition(snapshot: Snapshot): SimParams | null {
  const feeTier = prefillFeeTier(snapshot);

  return buildParams({
    values: {
      size: DEFAULT_SIZE_USD,
      widthPct: DEFAULT_WIDTH_PCT,
      // A short snapshot cannot answer a 90-day question. Asking for fewer days
      // than it holds is the honest default; the configurator's field says the
      // same thing, and the result page refuses a lookback longer than the series.
      lookbackDays: Math.min(DEFAULT_LOOKBACK_DAYS, snapshot.series.day.length),
      feeTier: feeTier === null ? null : feeTier.value,
    },
    includeCosts: true,
    model: modelFor(snapshot.pool.type),
  });
}
