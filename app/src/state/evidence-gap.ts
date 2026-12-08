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
  R41:
    "The mechanism was identified, but the engine has no model for it. This is a gap in " +
    "Ambang, not a finding about the pool.",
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
