/**
 * Whether Ambang can simulate a pool, can only research it, or knows nothing about it.
 *
 * ## Why these are three states and not a boolean
 *
 * "This pool is not good" and "Ambang cannot analyse this pool" are different claims,
 * and a product that renders both as a disabled button teaches a reader that its
 * silence means the first. They are not the same. So the surface has three named
 * states, and each one is a fact about **Ambang's evidence**, never about the pool:
 *
 *   - `simulation-available` — a classification authorised the engine for this pool.
 *   - `research-only` — the mechanism is identified and the engine has no model for it
 *     (R41), or the evidence exists but does not resolve (a rule refused).
 *   - `data-unavailable` — there is no snapshot at all, so not even a mechanism could
 *     be identified.
 *
 * ## Why this is derived and not written down
 *
 * The state is computed by calling `classify` on the evidence the app already loads,
 * through the same `gateRun` the result page uses. A hardcoded list of which pools are
 * simulatable would be a second, unaudited authorization path — the exact thing Stage C
 * removed. When a registry is committed, every card changes state without an edit here.
 *
 * ## Why `unknown` snapshot type is not `data-unavailable`
 *
 * `PoolType: "unknown"` means the snapshot was recorded but nobody recorded what the
 * mechanism is. The data is present; the classification is unresolved. That is
 * `research-only`, and R31 says so by id.
 *
 * ## Why the reason is carried as a value
 *
 * Every state except `simulation-available` has a sentence and, where a rule fired, the
 * rule id. A card that says "research only" without saying which check failed is a card
 * the reader cannot act on, and the rule id is what makes the claim traceable to the
 * Phase 3.12 table.
 */
import { classify } from "../../../core/registry/classify.js";
import { sha256 } from "../../../core/hash/sha256.js";
import type { GateEvidence } from "../../../application/gate-run.js";
import type { Classification } from "../../../core/types/classification.js";
import type { RunGate } from "../../../core/types/authorization.js";
import type { Snapshot } from "../../../core/types/snapshot.js";

export type CapabilityState = "simulation-available" | "research-only" | "data-unavailable";

export type Capability = {
  readonly state: CapabilityState;
  /** One sentence for the card. Never empty. */
  readonly reason: string;
  /** The rule that decided it, when a rule did. `null` for `simulation-available`. */
  readonly rule: string | null;
};

/** The snapshot loaded for a pool, or the reason there is none. */
export type SnapshotPresence =
  | { readonly present: true; readonly snapshot: Snapshot }
  | { readonly present: false; readonly reason: string };

/**
 * The capability for one pool, from committed evidence.
 *
 * `classify` is the same function `gateRun` calls, and it is called with the snapshot's
 * own `pool.type` — not with a model the UI picked — so this cannot report a pool as
 * simulatable on the strength of a choice the engine never made.
 */
export function capabilityOf(
  presence: SnapshotPresence,
  evidence: GateEvidence,
  asOf: string,
): Capability {
  if (!presence.present) {
    return { state: "data-unavailable", reason: presence.reason, rule: null };
  }

  const { snapshot } = presence;

  return describe(
    classify({
      registry: evidence.registry,
      pool: snapshot.pool.address,
      snapshotType: snapshot.pool.type,
      asOf,
      artifacts: evidence.artifacts,
      hasher: sha256,
    }),
  );
}

/**
 * The capability a classification implies.
 *
 * Split from `capabilityOf` because the two halves answer different questions: how to
 * classify, and what a classification means for a reader. The second half is where the
 * three states are decided, and it is pure — no registry, no clock, no I/O — so the
 * mapping can be read without holding the pipeline in mind.
 */
function describe(classification: Classification): Capability {
  if (classification.state === "verified-supported") {
    return grantedCapability(classification.authorization.mechanismId);
  }

  // Two ways to be research-only, and they are different findings: a mechanism that was
  // identified and has no engine model (R41), and evidence that did not resolve at all.
  if (classification.state === "verified-unsupported") {
    return {
      state: "research-only",
      reason: `The mechanism was identified as ${classification.mechanismId}, and the engine has no model for it (rule ${classification.refusal.rule}).`,
      rule: classification.refusal.rule,
    };
  }

  return refusedCapability(classification.refusal);
}

/**
 * The capability a `simulation-available` decision implies.
 *
 * Exported so a screen that already holds a gate — the Planner's configure step — can
 * state the state in the same words the Discover card uses, rather than writing a
 * second sentence about the same fact.
 */
export function grantedCapability(mechanismId: string): Capability {
  return {
    state: "simulation-available",
    reason: `The mechanism is identified as ${mechanismId} and the engine has a model for it.`,
    rule: null,
  };
}

/**
 * The capability a refusal implies, worded exactly as `describe` words it.
 *
 * The trailing `(rule R…)` is part of the reason's shape, not decoration: `RuleLine`
 * strips it and prints the id in its own monospace element, so a reason that dropped it
 * would render the id twice or not at all depending on which screen printed it.
 */
export function refusedCapability(refusal: {
  readonly reason: string;
  readonly rule: string;
}): Capability {
  return {
    state: "research-only",
    reason: `${refusal.reason} (rule ${refusal.rule}).`,
    rule: refusal.rule,
  };
}

/**
 * The capability for a decision the caller already holds, in either direction.
 *
 * ## Why the Planner needs this and not `capabilityOf`
 *
 * `capabilityOf` classifies from the evidence, which means reading the registry a
 * second time. The configure step already reads it through `useRunGate` to decide
 * whether the Run button may work, and two reads could in principle disagree. So the
 * step derives its chip from the *same* gate the run will use: one decision, one
 * sentence, and a chip that cannot say "Research only" above a button that works.
 *
 * `research-only` is the right state for every refusal here because the caller has a
 * snapshot in hand — `data-unavailable` is reserved for having none at all, which this
 * function cannot be handed.
 */
export function capabilityFromGate(gate: RunGate): Capability {
  if (gate.ok) return grantedCapability(gate.authorization.mechanismId);
  return refusedCapability(gate);
}

/**
 * The heading a card prints for a state.
 *
 * Exported so the label and the state cannot drift: a test asserts the pair, and a
 * screen that rendered `Simulation available` for `research-only` would fail it.
 */
export const CAPABILITY_LABEL: Readonly<Record<CapabilityState, string>> = {
  "simulation-available": "Simulation available",
  "research-only": "Research only",
  "data-unavailable": "Data unavailable",
};

/**
 * What a reader is told a state means, in one line, before they click anything.
 *
 * The distinction this table exists to keep: the second line is about Ambang, not about
 * the pool. A reader who reads "research only" as "this pool is bad" has been misled by
 * the product, and the wording is the only thing preventing it.
 */
export const CAPABILITY_DETAIL: Readonly<Record<CapabilityState, string>> = {
  "simulation-available": "Ambang holds verified evidence for this pool and can run a position on it.",
  "research-only": "Ambang cannot simulate this pool yet. That is a gap in Ambang's evidence, not a verdict on the pool.",
  "data-unavailable": "No snapshot is committed for this pool, so there is nothing to read yet.",
};
