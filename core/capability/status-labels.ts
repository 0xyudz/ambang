/**
 * The five statuses and five capabilities in the product's words.
 *
 * ## Why the labels are a table and not a `switch` at each call site
 *
 * A status is rendered on a Discover card, a Passport, an Intelligence head and a Planner
 * step. If each one chose its own words, the same pool could read "Partly available" on one
 * screen and "Insufficient data" on another, and a reader would reasonably conclude the two
 * screens disagreed. The mapping lives here, once, and a test asserts every key.
 *
 * ## Why the detail lines are separate from the labels
 *
 * The label is a chip: three or four words. The detail is the sentence that stops a reader
 * misreading it. The distinction that matters most is that `insufficient-data` and
 * `security-requirement-not-satisfied` are both about **Ambang**, not about the pool — a
 * reader who reads either as "this pool is bad" has been misled by the product, and the
 * wording is the only thing preventing it.
 */
import type { CapabilityId, CapabilityStatus } from "../types/capability.js";

/** The heading a surface prints for a status. Asserted by test, so it cannot drift. */
export const STATUS_LABEL: Readonly<Record<CapabilityStatus, string>> = {
  available: "Available",
  "available-with-limitations": "Available with limitations",
  "insufficient-data": "Insufficient data for this analysis",
  "security-requirement-not-satisfied": "Security requirement not satisfied",
  "provider-unavailable": "Provider unavailable",
  "unsupported-by-this-build": "Unsupported by this build",
};

/** What a reader is told a status means, in one line, before they act on it. */
export const STATUS_DETAIL: Readonly<Record<CapabilityStatus, string>> = {
  available: "Ambang holds what this capability needs and can answer.",
  "available-with-limitations":
    "Ambang can answer, and the limitations below say what the data cannot support.",
  "insufficient-data":
    "The data this capability needs is not here. That is a gap in Ambang's evidence, not a verdict on the pool.",
  "security-requirement-not-satisfied":
    "A control that must hold before this capability may be used does not hold. That is a fact about this deployment, not a verdict on the pool. More data will not close it; an operator has to.",
  "provider-unavailable":
    "The market-data provider could not be reached. Nothing about the pool was established, so this is a moment to retry rather than a finding.",
  "unsupported-by-this-build":
    "Ambang identified what this pool is and has no model for it yet. That is a gap in Ambang, and more evidence will not close it.",
};

/** The name of each capability, for a heading or a chip. */
export const CAPABILITY_NAME: Readonly<Record<CapabilityId, string>> = {
  research: "Research",
  "historical-analysis": "Historical Analysis",
  intelligence: "Intelligence",
  simulation: "Simulation",
  "verified-execution": "Verified Execution",
};

/**
 * Whether a status permits the capability to be used.
 *
 * Deliberately a function rather than a `status === "available"` comparison at each call
 * site: `available-with-limitations` **is** usable, and a caller that forgot the second case
 * would disable a capability the product can actually offer. A future status added to the
 * union fails the exhaustive record above instead of silently defaulting to usable.
 */
export function isUsable(status: CapabilityStatus): boolean {
  return status === "available" || status === "available-with-limitations";
}
