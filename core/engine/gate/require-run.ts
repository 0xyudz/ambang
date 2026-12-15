/**
 * `requireRun`: the one line that stands between a gate and `simulate()`.
 *
 * ## Why every engine surface calls this, and not just the pages
 *
 * Phase 3.12 §7.7 states the invariant: for every `simulate()` site, reaching the
 * engine requires an authorization that came from `classify`. A page that checks the
 * gate and then hands the engine a bare `SimulateInput` satisfies the page and not the
 * invariant, because the *next* caller — a test, a script, a repair — has no check to
 * inherit.
 *
 * So the gate travels with the request. `StabilityRequest`, `rollingRun`'s input and
 * the two result-page use cases all carry a `RunGate`, and each one calls this
 * function immediately before the engine. A refused gate cannot reach `simulate` by
 * forgetting a branch, because the branch that would skip the call is the branch this
 * function's throw creates.
 *
 * ## Why a throw here is right when `classify` refuses by value
 *
 * `classify` is total because a caller must be able to *report* a refusal — it is a
 * decision, and a decision is data. This is not a decision: it is a precondition
 * violated. A surface that received a refused gate and called the engine anyway is a
 * programming error, and the two existing behaviours in this codebase that are
 * programming errors — a caller mistake in `computeOutcomes`, a bad config in
 * `rollingReadiness` — throw for the same reason. The pages check the gate first and
 * render the sentence, so this throw is the second line rather than the error path.
 *
 * ## Why the error carries the rule
 *
 * A `RunRefused` names the rule that fired so a caller that catches it can still say
 * which check failed. Without it a caught refusal reads as "not allowed", which is the
 * generic message Phase 3.11 M6 exists to eliminate.
 */
import type { Authorization, RunGate } from "../../types/authorization.js";

/**
 * A gate that refused, thrown at the engine boundary.
 *
 * Separate from `SimulationRefused` in `application/run-simulation.ts` on purpose:
 * that one is the *use case's* error, converted from a decision at the outermost
 * boundary. This one is a violated precondition inside `core/`, and the two should not
 * be catchable as each other — a caller that handles one has not handled the other.
 */
export class RunRefused extends Error {
  readonly rule: string;
  /**
   * The classifier's own reason, kept as a field as well as folded into the message.
   *
   * `runSimulation` converts this into `SimulationRefused`, which the boundary maps to a
   * refusal body, and that body carries the rule *and* the reason as separate values. Recovering
   * the reason by slicing it out of `${reason} (rule ${rule}).` would work until the sentence
   * changed, so the two facts the error was constructed from are both kept.
   */
  readonly reason: string;

  constructor(rule: string, reason: string) {
    super(`${reason} (rule ${rule}).`);
    this.name = "RunRefused";
    this.rule = rule;
    this.reason = reason;
  }
}

/**
 * The authorization behind a gate, or a throw naming why there is none.
 *
 * The return type is the non-nullable `Authorization`, so the engine's input can be
 * built from a value that is only obtainable from an authorised gate. That is the
 * compiler's half of the guarantee; the throw is the runtime's.
 */
export function requireRun(gate: RunGate): Authorization {
  if (!gate.ok) throw new RunRefused(gate.rule, gate.reason);

  return gate.authorization;
}

/**
 * The refusal a gate carries, or `null` when the run may proceed.
 *
 * For the surfaces that answer with a value rather than an exception — Stability's
 * progress state, Rolling's `{ ok: false, reason }` — so a page can render a sentence
 * without a `try`, and without inventing a second wording for the same refusal.
 */
export function gateRefusal(gate: RunGate): { readonly rule: string; readonly reason: string } | null {
  if (gate.ok) return null;

  return { rule: gate.rule, reason: gate.reason };
}
