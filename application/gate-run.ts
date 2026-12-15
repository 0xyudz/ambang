/**
 * `gateRun`: the one function that turns committed evidence into permission to run.
 *
 * ## Why this exists as a function rather than a port
 *
 * Until Stage C, `runSimulation` asked an injected port for an authorization. That
 * made the boundary testable, and it also made it forgeable: a caller could inject a
 * port that answered `authorized` without anything being classified, and the use
 * case had no way to tell. The tests did exactly that, deliberately, and the result
 * was indistinguishable from a real authorization at every point downstream.
 *
 * Stage C closes that. The authorization is now **computed here**, from `classify()`
 * over the registry and evidence the caller reads. The caller still supplies I/O — it
 * must, this is the edge — but it supplies *bytes*, not a verdict. A forged registry
 * is a forged registry, refused by R14/R15 exactly like a forged artifact; a forged
 * authorization is now unrepresentable, because nothing in this chain accepts one.
 *
 * ## The two steps, and why they are separate
 *
 * `classify` answers "is this pool one the engine can calculate, and what did the
 * registry say it is". `authorizeRun` answers "is *this run* the run that
 * classification authorised" — same family, same requested model, same snapshot
 * type. Phase 3.12 §7.2. Neither subsumes the other: a classification can be perfect
 * while the request asks for a different model, and the request can match while the
 * classification is unresolved.
 *
 * ## What the authorization is bound to
 *
 * Five primitives, unchanged from Phase 3.12 §7.2: `mechanismId`, `family`,
 * `registryVersion`, `registryHash`, `classifiedAsOf`. The **pool** and the
 * **network** are bound indirectly, and that is the contract's design rather than an
 * omission: R04 looks the entry up under the key `<network>:<pool>`, and R05/R06
 * prove the entry's own `network` and `poolAddress` agree with it. A different pool
 * is therefore either a different registry entry or a different registry, and in both
 * cases the `registryHash` inside the authorization differs. Adding a `pool` field
 * would move `resultHash` for every issued receipt, which Phase 3.12 §8.1 forbids for
 * a reason the contract states: the locator is already outside the hash.
 *
 * ## Why `asOf` is the caller's clock and not read here
 *
 * `classify` reads no clock (Phase 3.12 H5). The trusted instant arrives from the
 * application boundary — `deps.now()` in the use case, `new Date().toISOString()` in
 * a page — and it is recorded inside the authorization, so a replay re-decides
 * freshness against the instant that was hashed rather than against today.
 *
 * ## What this cannot establish
 *
 * That the registry describes the chain. A registry and an artifact can be fabricated
 * together and pass every rule (H1 residual, Phase 3.12 §4.7). The claim here is
 * consistency with committed bytes and agreement between three independent claims
 * about the pool's family — never authenticity.
 */
import { authorizeRun } from "./authorize-run.js";
import { classify } from "../core/registry/classify.js";
import type { Classification } from "../core/types/classification.js";
import type { Hasher } from "../core/hash/digest.js";
import type { RuleRefusal } from "../core/types/classification.js";
import type { RunGate } from "../core/types/authorization.js";

/**
 * The evidence a gate is decided from.
 *
 * `unknown` for both fields because they are parsed JSON off a filesystem or a
 * network response. A typed promise here would be a lie `classify` then has to
 * disprove one rule at a time; `unknown` puts the refusal where the field is read.
 */
export type GateEvidence = {
  /** The parsed registry, or `null` when none is committed. */
  readonly registry: unknown;
  /** Artifact path -> file text, or a marker for an unreadable entry. */
  readonly artifacts: unknown;
  /**
   * The registry exactly as committed, before any deployment policy was merged into it.
   *
   * ## Why this is separate from `registry`
   *
   * R49 verifies a signature over the **committed document**. The operator signs bytes in
   * `data/registry/registry.json`; they cannot sign a document that only exists after a
   * deployment merges its own policy values into it, because the merged form depends on which
   * policies that deployment happens to supply.
   *
   * So when a caller merges policies it must say what it merged *into*, and the trust check
   * uses that. A deployment that merges and omits this field makes the digest disagree with
   * the manifest, which R49 refuses — fail-closed, and the refusal names the anchor.
   *
   * Absent means "nothing was merged", in which case `registry` is the committed document and
   * is what a signature must cover. Test fixtures leave it unset for exactly that reason.
   */
  readonly committedRegistry?: unknown;
};

export type GateInput = {
  readonly evidence: GateEvidence;
  /** The pool address the run names. */
  readonly pool: unknown;
  /** `snapshot.pool.type`, as the caller read it. */
  readonly snapshotType: unknown;
  /** The `SimParams` the run was requested with; `.model` is what is compared. */
  readonly params: unknown;
  /** The trusted instant from the application boundary. */
  readonly asOf: unknown;
  readonly hasher: Hasher;
  /**
   * The PDA deriver R42 needs, or omitted to fail closed at R44.
   *
   * Optional in the type because a caller that has not been wired for derivation is a
   * state this function must survive. Omitting it does not skip the check — it refuses
   * with R44, which is the difference between "unverified" and "verified".
   */
  readonly deriveProgramAddress?: unknown;
};

/**
 * Classify, then check the run against the classification. Total: never throws.
 *
 * A refused classification propagates its **own** rule rather than being collapsed
 * into R41, so a reader who sees R04 knows to record evidence and a reader who sees
 * R41 knows the engine has no model. Those are different jobs for different people.
 */
export function gateRun(input: GateInput): RunGate {
  const classification = classify({
    registry: input.evidence.registry,
    pool: input.pool,
    snapshotType: input.snapshotType,
    asOf: input.asOf,
    artifacts: input.evidence.artifacts,
    hasher: input.hasher,
    deriveProgramAddress: input.deriveProgramAddress,
  });

  const verdict = authorizeRun({
    classification,
    snapshotType: input.snapshotType,
    params: input.params,
  });

  if (verdict.kind === "refused") return refused(verdict.refusal);

  return granted(classification);
}

function refused(refusal: RuleRefusal): RunGate {
  return { ok: false, rule: refusal.rule, reason: refusal.reason };
}

/**
 * The authorization, taken from the classification rather than from `authorizeRun`.
 *
 * `authorizeRun` returns the family it verified, not the authorization itself, so
 * there is exactly one value in scope that carries a mechanism id and a registry
 * digest — the one `classify` produced. The narrowing is a re-check rather than a
 * cast: `authorizeRun` already proved the state, and a value whose types were erased
 * on the way in must still not reach a receipt.
 */
function granted(classification: Classification): RunGate {
  if (classification.state !== "verified-supported") {
    return { ok: false, rule: "R41", reason: "classification-carries-no-authorization" };
  }

  return { ok: true, authorization: classification.authorization };
}
