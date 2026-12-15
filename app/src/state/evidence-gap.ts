/**
 * What is missing, when a rule refused a pool.
 *
 * ## Why the rule id is not enough on its own
 *
 * `Research only` plus `rule R01` tells a reader that a check failed and which check
 * it was. It does not tell them what to go and record. On this repository every
 * committed pool stops at R01 because `data/registry/` does not exist (Phase 3.12
 * §10.5, P-1), and "registry-malformed" reads to a non-author as a bug in the
 * registry rather than as an absent file. So the gap is stated in the reader's own
 * terms: which file is not there, and what therefore cannot be decided.
 *
 * ## Why the table is keyed by rule id
 *
 * The rule id is the classifier's own vocabulary and it is already on screen, so it
 * is the only key that cannot drift. A table keyed by wording would go stale the
 * first time a reason sentence changed. Rules this table does not describe fall back
 * to a sentence that points at the reason above rather than inventing an explanation
 * — an invented gap is worse than a vague one, because a reader may act on it.
 *
 * ## Why this lives beside `capability.ts`
 *
 * Both answer the same question — what does Ambang's evidence support — and the
 * screen that prints the gap also prints the capability. Keeping them in one
 * directory is what stops a second copy of this table appearing under `pages/`.
 */
import type { Capability } from "./capability.js";

/** Rule id -> the evidence a reader would have to record for the check to pass. */
const GAP: Readonly<Record<string, string>> = {
  R01:
    "No registry is committed at data/registry/registry.json, so the classifier had no " +
    "document to read. Without it there is no pool entry, no mechanism record and no " +
    "evidence artifact to verify.",
  R04:
    "The registry was read but holds no entry for this pool address, so nothing about its " +
    "mechanism has been recorded.",
  R08:
    "The registry names an evidence kind that was never recorded for this pool, so the " +
    "mechanism cannot be confirmed against a recorded response.",
  R09:
    "The registry names an evidence artifact that is not committed to this deployment, so " +
    "the digest it records cannot be checked against any bytes.",
  R13:
    "A committed evidence artifact could not be read as JSON, so the recorded response " +
    "cannot be inspected.",
  R15:
    "A committed evidence artifact does not hash to the digest the registry records for it, " +
    "so it cannot be treated as the response that was classified.",
  R31:
    "The snapshot does not record what mechanism this pool uses, so no model can be selected " +
    "for it even though its price history is present.",
  R36:
    "The registry carries no usable freshness policy, so no observation can be judged fresh. " +
    "An operator has to supply a policy naming a maximum age for both evidence kinds and a " +
    "clock-skew allowance before any pool may be simulated. The refusal above names which part " +
    "of the policy is missing or malformed.",
  R41:
    "The mechanism was identified, but the engine has no model for it. This is a gap in " +
    "Ambang, not a finding about the pool.",
  R46:
    "The evidence artifact does not record which commitment level was requested, or records one " +
    "weaker than this deployment's minimum. Ambang cannot tell how settled the state was when " +
    "it was read, so it will not treat the reading as evidence.",
  R47:
    "The evidence artifact declares no provider endpoint, or declares one this deployment has " +
    "not approved. That is not a finding about the pool: it means the source of the reading is " +
    "not established, so the reading is not evidence yet.",
  /*
   * R49 — registry trust.
   *
   * Added because this repository refuses **every** pool at R49, and the fallback sentence
   * ("the classification stopped at rule R49") was the whole explanation a reader got. R49 is an
   * operator-satisfiable control like R36, R46 and R47, so it owes the reader the same thing they
   * owe: the name of the input that is missing.
   */
  R49:
    "No trust anchor is provisioned for the registry, so its signature cannot be checked. An " +
    "operator has to record the key that signs the registry manifest, and the path to that " +
    "signed manifest, before any registry revision can be treated as evidence.",
  // R50 — the RPC is not the cluster this deployment claims to be reading.
  R50:
    "The RPC's genesis hash could not be confirmed as the cluster this deployment expects, so " +
    "the chain the evidence came from cannot be established. An operator has to supply a genesis " +
    "reader for the configured RPC before on-chain evidence can be trusted.",
  // R45 — the snapshot describes a different pool from the one the run was authorized for.
  R45:
    "The snapshot file describes a pool other than the one the run was authorized for, so " +
    "simulating it would put one pool's candles under another pool's authorization. The file has " +
    "to be re-captured against the pool address it is filed under.",
  // R51 is produced by `classify` (not by the application boundary), so it reaches this table
  // through `capability.rule` like any other. Until Phase 10.9.8 it did not, and a reader whose
  // pool was refused for unrecorded provenance was told only "the classification stopped at
  // rule R51" — while R36, added in the same phase, had a real sentence. A rule that refuses a
  // pool for a reason an operator can act on must say what to go and record.
  R51:
    "The evidence artifact predates the source-identity contract, or does not record which " +
    "cluster and provider served it, or records no slot. Ambang cannot show that the bytes " +
    "came from the chain it thinks they came from, so it will not treat them as evidence. " +
    "Re-capture the pool with a recorder that writes sourceIdentity and the response slot.",
};

/**
 * The missing evidence for a refused capability, or `null` when no rule fired.
 *
 * `null` is the `data-unavailable` case: there is no snapshot at all, so no rule was
 * reached and the capability's own reason already says what is absent. Printing a
 * second sentence there would describe a classification that never ran.
 */
export function evidenceGap(capability: Capability): string | null {
  if (capability.rule === null) return null;

  return (
    GAP[capability.rule] ??
    `The classification stopped at rule ${capability.rule}, and its reason above names what ` +
      "it found."
  );
}
