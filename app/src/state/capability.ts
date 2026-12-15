/**
 * Whether Ambang can simulate a pool, can only research it, or knows nothing about it.
 *
 * ## Why these are four states and not a boolean
 *
 * "This pool is not good" and "Ambang cannot analyse this pool" are different claims,
 * and a product that renders both as a disabled button teaches a reader that its
 * silence means the first. They are not the same. So the surface has four named
 * states, and each one is a fact about **Ambang**, never about the pool:
 *
 *   - `simulation-available` — the authorization service authorised the engine for this pool.
 *   - `research-only` — the mechanism is identified and the engine has no model for it
 *     (R41), or the evidence exists but does not resolve (a rule refused).
 *   - `data-unavailable` — there is no snapshot at all, so not even a mechanism could
 *     be identified.
 *   - `authorization-unavailable` — the snapshot exists and the question could not be
 *     asked. This is the fourth state because an outage is not a refusal: rendering it
 *     as `research-only` prints a rule id for a check that never ran, which is the
 *     fabricated R36 the authorization route exists to remove.
 *
 * ## Where each state comes from
 *
 * `capabilityFromAuthorization` maps the server's decision — the same `RunGate` the run
 * route acts on — into a state. `capabilityOf` still exists for the screens that
 * *describe* committed bytes, and it is deliberately not used to decide whether a run
 * may happen: the browser never holds the operator's freshness policy, so its own
 * classification of the raw registry is R36 for every pool.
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
import { deriveProgramAddress } from "../../../adapters/solana/program-address.js";
import { statusOfRefusal } from "../../../core/capability/rule-class.js";
// A value import, not only the re-export below: `capabilityDetail` reads this table, and a
// re-export does not create a local binding.
import { STATUS_DETAIL } from "../../../core/capability/status-labels.js";
import type { GateEvidence } from "../../../application/gate-run.js";
import type { Classification } from "../../../core/types/classification.js";
import type { CapabilityStatus } from "../../../core/types/capability.js";
import type { RunGate } from "../../../core/types/authorization.js";
import type { Snapshot } from "../../../core/types/snapshot.js";
import type { AuthorizationOutcome } from "./authorization-client.js";
import { refusalProse } from "./refusal-prose.js";

export type CapabilityState =
  | "simulation-available"
  | "research-only"
  | "data-unavailable"
  | "authorization-unavailable";

export type Capability = {
  readonly state: CapabilityState;
  /** One sentence for the card. Never empty. */
  readonly reason: string;
  /** The rule that decided it, when a rule did. `null` for `simulation-available`. */
  readonly rule: string | null;
  /**
   * The five-capability status this state corresponds to.
   *
   * ## Why this is a second field rather than a replacement for `state`
   *
   * `state` decides layout and whether an execution door opens, and dozens of screens and
   * tests read it. `status` answers the different question the mission asks — *which remedy*
   * does this finding need — and the two are not in one-to-one correspondence: `research-only`
   * covers a missing file, a security refusal and an unmodelled mechanism, which are three
   * different statuses.
   *
   * ## Why it is optional on the type and always present in practice
   *
   * Every constructor in this module sets it. It is optional so that a hand-built literal in a
   * fixture — of which the suite has several dozen, each testing layout rather than status —
   * does not have to restate a value it is not testing. `capabilityStatus` derives it when it
   * is absent, from the same rule table the constructors use, so a literal cannot assert a
   * status inconsistent with its own rule.
   */
  readonly status?: CapabilityStatus;
};

/**
 * The status of a capability, whether or not its literal carried one.
 *
 * ## Why the derivation lives here
 *
 * A fixture that writes `{ state: "research-only", rule: "R36" }` must not be able to claim
 * `status: "available"` — the pair would be a finding no rule can produce, and a test built on
 * it would prove nothing. Deriving from `rule` when `status` is absent means the only way to
 * get a status is the same table the real constructors use.
 */
export function capabilityStatus(capability: Capability): CapabilityStatus {
  if (capability.status !== undefined) return capability.status;
  if (capability.rule !== null) return statusOfRefusal(capability.rule);
  // An unobtained decision is not a data gap: no amount of recording closes it, and the
  // remedy is to ask again. `provider-unavailable` is the one status whose remedy is
  // "retry", which is exactly what an unreachable authorization service needs.
  if (capability.state === "authorization-unavailable") return "provider-unavailable";

  return capability.state === "simulation-available" ? "available" : "insufficient-data";
}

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
    return { state: "data-unavailable", reason: presence.reason, rule: null, status: "insufficient-data" };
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
      deriveProgramAddress,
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
      status: "unsupported-by-this-build",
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
    status: "available",
  };
}

/**
 * The capability for data Ambang can *read* but has not *verified*: research only, no rule.
 *
 * ## Why this exists, and why it is not `capabilityOf` with an absent snapshot
 *
 * `capabilityOf` answers "what does the classifier say about this pool", and a pool with no
 * snapshot has no classification, so it returns `data-unavailable` — "there is nothing to
 * read yet". That is right for a pool Ambang knows nothing about. It is **wrong** for a live
 * CoinGecko pool, which arrives with liquidity, volume, OHLCV and trades: there is plenty to
 * read, there is just nothing *verified*. Reporting `data-unavailable` there contradicted
 * the Intelligence page, which renders Trading Hours and Data Coverage panels for the very
 * same record. A reader met "Data unavailable" above two populated panels.
 *
 * So the state is stated for what it is. `research-only` is the true claim: the market data
 * is real and readable, and it is not evidence, so nothing may be simulated from it.
 *
 * ## Why `rule` is `null`
 *
 * No rule fired. R36, R41 and the rest are checks on committed evidence, and no evidence was
 * committed. A rule id here would point a reader at a check that never ran, which is the
 * over-claiming this repository treats as a defect rather than a detail.
 *
 * ## Why this is a constructor rather than a literal at each call site
 *
 * `research-only` is reachable from three places — the live card, the live detail page and
 * the live Intelligence body — and they must agree. A literal in each file is three chances
 * to write `simulation-available` by accident on the one screen nobody re-tested.
 */
export function researchOnlyCapability(reason: string): Capability {
  return { state: "research-only", reason, rule: null, status: "available-with-limitations" };
}

/**
 * The capability a refusal implies, worded exactly as `describe` words it.
 *
 * The trailing `(rule R…)` is part of the reason's shape, not decoration: `RuleLine`
 * strips it and prints the id in its own monospace element, so a reason that dropped it
 * would render the id twice or not at all depending on which screen printed it.
 *
 * ## Why the classifier's slug is translated here
 *
 * `refusal.reason` arrives as a machine slug — `evidence-age-limit-unset:freshness-policy-
 * malformed` — because that is what `core/registry/rules.ts` builds and what tests assert
 * on. Printed verbatim it became the Intelligence page's headline, which told a reader
 * that a rule fired and then handed them two hyphenated tokens. `refusalProse` turns the
 * slug into a sentence; a reason it does not recognise passes through unchanged, so this
 * cannot invent an explanation the classifier did not give.
 *
 * The rule id is untouched and still travels as `rule`, which is what keeps the claim
 * traceable once the prose has replaced the slug.
 */
export function refusedCapability(refusal: {
  readonly reason: string;
  readonly rule: string;
}): Capability {
  return {
    state: "research-only",
    reason: `${refusalProse(refusal.reason)} (rule ${refusal.rule}).`,
    rule: refusal.rule,
    // The status is decided by the rule that fired, not by the fact that one did: R36, R46,
    // R47, R49, R50 and R51 are controls an operator satisfies, and R01/R04/R15/R38 are
    // evidence someone records. Reporting both as one status is the conflation this milestone
    // removes. See `core/capability/rule-class.ts` for the table and why it defaults safely.
    status: statusOfRefusal(refusal.rule),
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
 * The capability for a decision the browser had to ask for, in all three outcomes.
 *
 * ## Why this is not `capabilityFromGate`
 *
 * `capabilityFromGate` takes a `RunGate`, which only exists once the server has answered.
 * `AuthorizationOutcome` is the wider type: it also carries the case where the question never
 * reached the authority. Mapping that case through `capabilityFromGate` is not expressible,
 * which is the point — an outage has no `RunGate` to be mistaken for one.
 *
 * ## Why the failure branch does not borrow a refusal
 *
 * A dead endpoint, a proxy error and a body this build cannot read are all "this browser could
 * not obtain a decision". Reporting any of them as `research-only` would print a rule id for a
 * check that never ran, and on this repository that id would be R36 — the fabricated verdict the
 * decision route was built to remove. So the third branch is its own state.
 */
export function capabilityFromAuthorization(outcome: AuthorizationOutcome): Capability {
  if (!outcome.ok) return authorizationUnavailableCapability(outcome.message);

  return capabilityFromGate(outcome.gate);
}

/**
 * The capability for a question that was asked and not answered.
 *
 * ## Why `status` is deliberately left unset
 *
 * `capabilityStatus` derives `provider-unavailable` for this state — the one status whose remedy
 * is "retry" — so a caller that needs the five-capability vocabulary gets the right answer. But
 * `capabilityDetail` returns the state's own sentence only when `status` is absent, and the
 * derived status's sentence is about the **market-data** provider. Printing "the market-data
 * provider could not be reached" above a failed authorization call would send the reader to the
 * wrong service, so the state sentence wins and the derivation stays a fallback for consumers
 * that ask for a status.
 *
 * ## Why `rule` is `null`
 *
 * Nothing refused the pool. A rule id here would be a finding the classifier never produced.
 */
export function authorizationUnavailableCapability(message: string): Capability {
  return {
    state: "authorization-unavailable",
    reason: message,
    rule: null,
  };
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
  "authorization-unavailable": "Authorization unavailable",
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
  "authorization-unavailable":
    "This deployment could not be asked whether the pool may be simulated, so nothing is claimed about it. Nothing refused the pool — the question did not reach the authority, and retrying is what would answer it.",
};

/**
 * The sentence a card prints under the chip.
 *
 * ## Why the status detail wins over the state detail
 *
 * `CAPABILITY_DETAIL["research-only"]` says "Ambang cannot simulate this pool yet. That is a
 * gap in Ambang's evidence" — which is true for a missing file and **false** for a security
 * refusal, where the evidence is present and a control declined it. Reading the status means
 * a pool refused by R46 is told that an operator has to act, and a pool refused by R04 is told
 * that evidence is missing, from the same table the model used.
 *
 * The state detail remains the fallback for a capability built without a status, which is the
 * hand-built literal case in fixtures.
 */
export function capabilityDetail(capability: Capability): string {
  // `capabilityStatus` rather than `capability.status`: a hand-built literal may carry a rule
  // and no explicit status, and reading the raw field would fall back to the state's generic
  // sentence — which is exactly the conflation this function exists to remove.
  if (capability.status === undefined && capability.rule === null) {
    return CAPABILITY_DETAIL[capability.state];
  }

  return STATUS_DETAIL[capabilityStatus(capability)];
}

/**
 * The heading for a capability's *status*, which is a finer fact than its state.
 *
 * ## Why both tables exist
 *
 * `CAPABILITY_LABEL` answers "can Ambang run this pool", which decides layout and whether a
 * door opens. The status answers "what remedy does this finding need", which is what a reader
 * acts on — and one state maps to several statuses. A pool that is `research-only` because of
 * R36 needs an operator; the same state because of R01 needs a registry file. This table is
 * the one a chip reads when it can show the difference.
 *
 * Re-exported from `core/capability/status-labels.ts` rather than restated, so a screen cannot
 * word a status differently from the model that produced it.
 */
export { STATUS_LABEL, STATUS_DETAIL } from "../../../core/capability/status-labels.js";