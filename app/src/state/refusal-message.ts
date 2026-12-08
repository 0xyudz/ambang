/**
 * The one sentence a refused run is reported with.
 *
 * ## Why this is a module and not a private function
 *
 * The sentence was written inside `useRunSimulation.ts`, and the Planner's configure
 * step now has to state the same outcome *before* the reader clicks Run. Two copies of
 * one refusal is how a product ends up describing the same decision two ways — the
 * failure this repository spends most of its comments avoiding.
 *
 * ## Why the reason comes before the rule
 *
 * The reason is what a reader can act on ("registry-malformed:absent" names the missing
 * file); the rule id is what makes the claim traceable to the Phase 3.12 table. Printing
 * the id first would make the sentence read as an error code with prose attached.
 *
 * ## What this sentence must not say
 *
 * It must not say the pool is bad, and it must not say the run failed. Nothing ran: the
 * gate refused to start it. The wording names the pool as *not authorized to be
 * simulated*, which is a fact about Ambang's evidence and the request, not about the
 * pool's quality.
 */
import type { RunGate } from "../../../core/types/authorization.js";

/** The refusal, as the sentence every screen prints. */
export function refusalMessage(gate: Extract<RunGate, { ok: false }>): string {
  return `This pool is not authorized to be simulated: ${gate.reason} (rule ${gate.rule}).`;
}
