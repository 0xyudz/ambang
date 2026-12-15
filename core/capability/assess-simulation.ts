/**
 * Simulation: may the engine compute a position on this pool?
 *
 * ## What this capability needs
 *
 * A committed snapshot, and a classification that authorised the engine. It does **not** need
 * a market-data record: a pool Ambang has committed evidence for can be simulated with the
 * provider unreachable, because the engine reads the snapshot and nothing else. That is the
 * isolation the mission asks for, and it falls out of this module not reading `market`.
 *
 * ## Why a gapped series is a limitation and not a refusal here
 *
 * Simulation does **not** assume continuity. `runSimulation` passes `snapshot.series.day` to
 * the engine, and `simulate` is index-based: it walks the candles it was given and never
 * converts a timestamp into an elapsed duration. A hole in any series therefore cannot change a
 * number the run produces, which is why no run-path rule refuses on one.
 *
 * This module used to say the opposite — that R48 refused a specific run under a specific
 * policy, and that a hole made a run "refusable" — and that claim was measurably wrong. R48 is
 * retired: no code path raises it. See `application/simulation-refusals.ts` and §29 of the
 * completion report.
 *
 * So a gap travels as a limitation on the verdict, and only as a limitation. Reporting it as
 * `insufficient-data` here would disable the capability for every pool with a hole, which is the
 * "reject the whole dataset" behaviour Q-2 forbids — and the hourly consumers that genuinely do
 * read `series.hour` (the Resolution Gap and the trading-hours profile) assess their own rows and
 * report their own limitations.
 */
import { granted, verdict } from "./verdict-of.js";
import { noClassificationVerdict, refusalVerdict } from "./refusal-verdict.js";
import type { AssessmentInput, CapabilityVerdict } from "../types/capability.js";

export function assessSimulation(input: AssessmentInput): CapabilityVerdict {
  if (input.snapshot !== "present") {
    return verdict(
      "simulation",
      "insufficient-data",
      "No committed snapshot was read for this pool, so the engine has no candles to compute " +
        "a position from.",
    );
  }

  if (input.classification === null) return noClassificationVerdict("simulation");

  const refusal = refusalVerdict("simulation", input.classification);
  if (refusal !== null) return refusal;

  return granted(
    "simulation",
    "The mechanism is identified, the engine has a model for it, and the classification " +
      "authorised a run on this pool.",
    input.limitations,
  );
}
