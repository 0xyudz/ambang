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
 * The reason is what a reader can act on; the rule id is what makes the claim traceable
 * to the Phase 3.12 table. Printing the id first would make the sentence read as an error
 * code with prose attached.
 *
 * ## Why the reason is translated
 *
 * `gate.reason` is the classifier's machine slug (`registry-malformed:absent`,
 * `evidence-age-limit-unset:freshness-policy-malformed`). It is the right key for a test
 * and the wrong sentence for a person, so `refusalProse` turns it into English before it
 * reaches a screen. An unrecognised reason passes through unchanged rather than becoming a
 * generic apology, because a specific slug is still more use than "something went wrong".
 *
 * ## What this sentence must not say
 *
 * It must not say the pool is bad, and it must not say the run failed. Nothing ran: the
 * gate refused to start it. The wording names the pool as *not authorized to be
 * simulated*, which is a fact about Ambang's evidence and the request, not about the
 * pool's quality.
 */
import type { RunGate } from "../../../core/types/authorization.js";
import { refusalProse } from "./refusal-prose.js";

/** The refused half of a `RunGate`. An authorised gate has no refusal to print. */
export type RefusedGate = Extract<RunGate, { readonly ok: false }>;

/** The refusal, as the sentence every screen prints. */
export function refusalMessage(gate: RefusedGate): string {
  return `This pool is not authorized to be simulated: ${refusalProse(gate.reason)} (rule ${gate.rule}).`;
}

/**
 * The classifier's slug, recovered from a refusal that travelled over the wire.
 *
 * ## Why this is needed at all
 *
 * `/api/simulation/run` answers a refusal as `{ rule, reason }`, but the `reason` it sends is
 * `SimulationRefused`'s own `message` — `` `${slug} (rule R49).` `` — because that class
 * builds the sentence the *server* prints. So the value reaching the browser is a slug with a
 * rule parenthetical glued on, and `refusalProse` keys its table on the bare slug.
 *
 * ## Why it is not `stripRule`
 *
 * `stripRule` (in `components/RuleLine.tsx`) removes the same parenthetical but then makes
 * sure the remainder ends in a period, because it feeds a rendered sentence. This one feeds a
 * *lookup key*, so it must return the slug exactly. Reusing `stripRule` here would produce
 * `registry-trust-unverified:trust-anchor-empty.` — which matches no row in the table, and the
 * page would print the slug verbatim, which is the defect this function exists to close.
 *
 * ## Why only an exact suffix is removed
 *
 * A reason that does not end in ` (rule <the rule that refused>).` is returned unchanged. The
 * message may be a sentence the run path wrote rather than a slug (R45's snapshot-binding
 * refusal is one), and `refusalProse` already passes an unrecognised reason through unchanged
 * rather than inventing an explanation for it.
 */
export function refusalReason(message: string, rule: string): string {
  const suffix = ` (rule ${rule}).`;

  return message.endsWith(suffix) ? message.slice(0, -suffix.length) : message;
}

/**
 * A refusal the server reported, rebuilt as the gate the refusal block renders.
 *
 * `null` when the server named no rule, which means the answer was not a decision about the
 * pool: a `configuration`, `snapshot`, `request` or `internal` refusal is a fact about this
 * deployment or this request, and printing a rule id for one would invent a classification
 * that never ran.
 */
export function refusedGate(rule: string | undefined, message: string): RefusedGate | null {
  if (rule === undefined) return null;

  return { ok: false, rule, reason: refusalReason(message, rule) };
}
