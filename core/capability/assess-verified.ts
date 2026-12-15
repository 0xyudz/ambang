/**
 * Verified Execution: may Ambang issue a receipt for this pool?
 *
 * ## Why this is a separate capability from Simulation
 *
 * Simulation computes numbers. Verified Execution issues a **receipt** — an artifact a reader
 * relies on to say that this pool, this evidence, this policy and this result belong together.
 * The difference is not a severity, it is a different claim, and it needs two things
 * Simulation does not:
 *
 *   1. the classification authorised the engine (shared with Simulation), and
 *   2. the deployment's own boundary checks held — the registry verified against a trusted
 *      key (R49) and the RPC is the cluster it claims (R50).
 *
 * A deployment can hold committed evidence and a working engine while its trust anchor is
 * empty. Simulation is genuinely available there; a receipt is not, because nothing
 * establishes that the registry the run was decided from is the registry the operator signed.
 *
 * ## Why `not-checked` is not treated as satisfied
 *
 * A browser rendering a chip has run neither R49 nor R50 — they live in `runSimulation`, which
 * the browser may not reach. If `not-checked` counted as satisfied, every Discover card would
 * report Verified Execution as available for a deployment whose trust anchor was never
 * provisioned, which is the single most consequential over-claim this product can make. So
 * the absence of the check is reported as `insufficient-data` with a sentence saying the check
 * has not run — which is true, and is not the same as saying it failed.
 *
 * ## Why the boundary refusal is a security status
 *
 * `unsatisfied` means a control the operator must provision does not hold. No additional data
 * closes it, so it is `security-requirement-not-satisfied` and the reason names the boundary
 * rather than inventing a rule id: the boundary refusals carry R49/R50 at the application
 * layer, and this module did not observe which one fired.
 */
import { granted, verdict } from "./verdict-of.js";
import { noClassificationVerdict, refusalVerdict } from "./refusal-verdict.js";
import type { AssessmentInput, CapabilityVerdict } from "../types/capability.js";

export function assessVerifiedExecution(input: AssessmentInput): CapabilityVerdict {
  if (input.snapshot !== "present") {
    return verdict(
      "verified-execution",
      "insufficient-data",
      "No committed snapshot was read for this pool, so there is no evidence a receipt could " +
        "bind.",
    );
  }

  if (input.classification === null) return noClassificationVerdict("verified-execution");

  const refusal = refusalVerdict("verified-execution", input.classification);
  if (refusal !== null) return refusal;

  return boundaryVerdict(input);
}

/**
 * The verdict once the classification authorised the engine.
 *
 * Split out so the boundary conditions read as the one thing they are: the additional claim
 * Verified Execution makes over Simulation.
 */
function boundaryVerdict(input: AssessmentInput): CapabilityVerdict {
  if (input.boundaryTrust === "unsatisfied") {
    return verdict(
      "verified-execution",
      "security-requirement-not-satisfied",
      "The pool is authorised to be simulated, but this deployment's registry trust or cluster " +
        "check does not hold, so no receipt may be issued. That is an operator control, not a " +
        "finding about the pool, and more evidence will not close it.",
    );
  }

  if (input.boundaryTrust === "not-checked") {
    return verdict(
      "verified-execution",
      "insufficient-data",
      "The pool is authorised to be simulated, but the deployment's registry trust and cluster " +
        "checks have not been run here, so a receipt cannot be promised. They run on the server " +
        "when a run is submitted.",
    );
  }

  return granted(
    "verified-execution",
    "The classification authorised the engine and this deployment's registry trust and cluster " +
      "checks hold, so a run on this pool may issue a receipt.",
    input.limitations,
  );
}
