/**
 * Why the four run panels have no figure on this screen, and which of two reasons it is.
 *
 * ## Why the recorded panels are not gated by this module
 *
 * The four recorded panels already answer every state they can be in, in their own words:
 * `exitPanel`, `basisPanel`, `tradingHoursPanel` and `coveragePanel` each turn "not recorded",
 * "could not be read" and "measured" into different sentences. Wrapping them in a second gate
 * would give the same absence two explanations, and the reader would have to decide which one
 * the product meant. So those four are rendered by their own builders and this module does not
 * speak for them.
 *
 * ## Why the run panels are gated here
 *
 * The four run panels compare two things one simulation produced. Intelligence runs no
 * simulation — building one would duplicate Planner's configuration workflow and give the same
 * evidence a second interpretation — so on this screen those panels have no inputs at all. Their
 * state is therefore a fact about **Ambang's classification** and about where the panel lives,
 * and it has to be said explicitly because there is no component to say it.
 *
 * ## Why there is no "checking" state here
 *
 * The page does not render any panel until the pool's capability has been read: while the
 * evidence is loading it renders a loading state for the whole page. So by the time this
 * function is called the capability is a value, and a `null` branch would be a state the code
 * cannot reach — a sentence about a case that never occurs is worse than no sentence, because it
 * suggests the case is handled somewhere it is not. The distinction that matters is between the
 * two reasons a refusal can have, and that is what the union carries.
 *
 * ## Why `unavailable` is a third member and not a refusal
 *
 * A refusal says the pool was declined, which names a rule and the evidence that would close
 * the gap. An outage says nothing about the pool at all: the question never reached the
 * authority. Rendering it as `refused` would print a rule id for a check that never ran and
 * send the reader to record evidence that cannot help, so it is its own case with no `missing`.
 *
 * ## Why `authorized` still shows no figure
 *
 * An authorized pool may be simulated, but this screen still has no run. The four panels compare
 * two things one run produced, so the honest content here is where they live and the door to
 * them, not a weaker copy of the result card. The sentence says exactly that rather than
 * apologising for an absence.
 */
import { evidenceGap } from "../../state/evidence-gap.js";
import type { Capability } from "../../state/capability.js";

/** Which committed recordings exist. Every field is a recorded fact, never a guess. */
export type Recordings = {
  readonly hourly: boolean;
  readonly exit: boolean;
  readonly basis: boolean;
};

export type RunAccess =
  /** A classification refused the pool. `missing` names the evidence that would close the gap. */
  | { readonly state: "refused"; readonly reason: string; readonly missing: string | null }
  /**
   * The decision could not be obtained. Not a refusal: nothing declined the pool, so there is
   * no rule and no evidence gap to name — only a service to retry.
   */
  | { readonly state: "unavailable"; readonly reason: string }
  /** The pool may be simulated, and the panels render beside the run rather than here. */
  | { readonly state: "authorized"; readonly reason: string };

export function runAccess(capability: Capability): RunAccess {
  if (capability.state === "authorization-unavailable") {
    return { state: "unavailable", reason: capability.reason };
  }
  if (capability.state !== "simulation-available") {
    return { state: "refused", reason: capability.reason, missing: evidenceGap(capability) };
  }
  return {
    state: "authorized",
    reason:
      "Ambang may simulate this pool. This panel compares two things one run produced, so it " +
      "renders beside that run rather than being computed a second time here.",
  };
}
