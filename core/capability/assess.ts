/**
 * The five assessments, run together, each from its own inputs.
 *
 * ## Why one entry point rather than five calls at each screen
 *
 * A screen that called five assessors itself could pass a different `AssessmentInput` to each,
 * and the one it passed to Simulation would eventually differ from the one it passed to
 * Verified Execution — which is exactly the drift that made "research is blocked by execution
 * policy" possible in the first place. One input, five independent readings of it, one order.
 *
 * ## What "independent" means precisely
 *
 * Each assessor reads only the fields it needs and ignores the rest. That is enforced by the
 * modules themselves rather than by this file: `assessResearch` does not read `classification`,
 * `assessSimulation` does not read `market`. So a caller cannot make research depend on
 * execution policy by passing a refused classification, because research never looks at it.
 *
 * The test asserts that property directly — a refused classification with a full market record
 * yields an available Research verdict — so a future edit that reintroduces the coupling fails
 * rather than silently regressing.
 */
import { assessResearch } from "./assess-research.js";
import { assessHistoricalAnalysis } from "./assess-historical.js";
import { assessIntelligence } from "./assess-intelligence.js";
import { assessSimulation } from "./assess-simulation.js";
import { assessVerifiedExecution } from "./assess-verified.js";
import type { Assessment, AssessmentInput, CapabilityId, CapabilityVerdict } from "../types/capability.js";

/** The order every surface reports the five capabilities in. */
const ORDER: readonly CapabilityId[] = [
  "research",
  "historical-analysis",
  "intelligence",
  "simulation",
  "verified-execution",
];

/** All five verdicts, in `ORDER`. */
export function assessCapabilities(input: AssessmentInput): Assessment {
  const byId: Readonly<Record<CapabilityId, () => CapabilityVerdict>> = {
    research: () => assessResearch(input),
    "historical-analysis": () => assessHistoricalAnalysis(input),
    intelligence: () => assessIntelligence(input),
    simulation: () => assessSimulation(input),
    "verified-execution": () => assessVerifiedExecution(input),
  };

  return ORDER.map((id) => byId[id]());
}

/** The verdict for one capability, for a screen that shows only one of them. */
export function assessCapability(
  id: CapabilityId,
  input: AssessmentInput,
): CapabilityVerdict {
  return assessCapabilities(input).find((entry) => entry.capability === id) ?? missing(id);
}

/**
 * Unreachable, and a throw rather than a fallback.
 *
 * `ORDER` and the record above are both exhaustive over `CapabilityId`, so a miss means one of
 * them was edited without the other. Returning a verdict there would hide that; throwing names
 * it. This cannot fire from a correct build, which is why it needs no test branch of its own.
 */
function missing(id: CapabilityId): never {
  throw new Error(`assessCapability: no assessor for capability ${id}`);
}
