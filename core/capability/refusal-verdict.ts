/**
 * The refusal classification, shared by the two execution capabilities.
 *
 * ## Why Simulation and Verified Execution read the same classification but differ
 *
 * Both are gated by `classify`, so both start from its output. They differ in what they
 * *add*: Simulation asks only "could the engine compute a position from this pool", while
 * Verified Execution additionally requires that the deployment's trust anchor and cluster
 * check held, because that is what makes the resulting receipt mean anything.
 *
 * Keeping the shared half here means the two capabilities cannot drift on which rule is a
 * security control or which status a refusal maps to. The divergence is then visible as the
 * one extra condition each adds, which is the whole of the difference between them.
 *
 * ## Why an unsupported mechanism is not a data gap
 *
 * R41 means the mechanism was identified correctly and the engine has no model for it. The
 * evidence is present, readable and current; nothing more can be collected to help. Reporting
 * it as `insufficient-data` sends a reader to record evidence that will not change the answer,
 * and reporting it as `available-with-limitations` offers a door that does not open. It gets
 * its own status: `unsupported-by-this-build`.
 */
import { verdict } from "./verdict-of.js";
import { statusOfRefusal } from "./rule-class.js";
import type { CapabilityId, CapabilityVerdict } from "../types/capability.js";
import type { Classification } from "../types/classification.js";

/**
 * The verdict a classification implies, or `null` when it authorised the engine.
 *
 * `null` rather than a verdict because the authorised case needs a capability-specific
 * sentence — Simulation says the engine may compute, Verified Execution says a receipt may be
 * issued — and this module must not choose one capability's words for the other.
 */
export function refusalVerdict(
  capability: CapabilityId,
  classification: Classification,
): CapabilityVerdict | null {
  if (classification.state === "verified-supported") return null;

  if (classification.state === "verified-unsupported") {
    return verdict(
      capability,
      "unsupported-by-this-build",
      `The mechanism was identified as ${classification.mechanismId}, and this build has no ` +
        `model for it (rule ${classification.refusal.rule}). That is a gap in Ambang, not a ` +
        "finding about the pool, and more evidence will not close it.",
      classification.refusal.rule,
    );
  }

  return verdict(
    capability,
    statusOfRefusal(classification.refusal.rule),
    `The classification did not resolve: ${classification.refusal.reason} ` +
      `(rule ${classification.refusal.rule}).`,
    classification.refusal.rule,
  );
}

/**
 * The verdict when no classification ran at all.
 *
 * This is not a refusal and must not be worded as one: no rule fired, so naming a rule would
 * point a reader at a check that never executed. `insufficient-data` is the right status
 * because the input the capability needs — a classification of committed evidence — is
 * simply not there.
 */
export function noClassificationVerdict(capability: CapabilityId): CapabilityVerdict {
  return verdict(
    capability,
    "insufficient-data",
    "No committed evidence was classified for this pool, so there is nothing for the " +
      "classifier to authorise. No rule ran: this is an absence of evidence, not a refusal.",
  );
}
