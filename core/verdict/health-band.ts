/**
 * The words the product uses for a health band, in one place.
 *
 * Two vocabularies, and they are not interchangeable:
 *
 *   - The **band word** is short and appears next to the number, as in
 *     `Ambang safe 75%`. It names which of the four bands the score fell into.
 *   - The **verdict phrase** answers the user's actual question about the range,
 *     as in `Ambang ±10% → In range`. It is a sentence fragment, and its subject
 *     is always the range.
 *
 * They are separate because the band is a score bucket and the verdict is a claim
 * about the position. Collapsing them would force the score's vocabulary onto the
 * verdict, and the brief's rule is that the verdict must be about the range.
 *
 * `incomplete` is not a failure and must never read like one. A component with no
 * data produces this band, and the honest phrase is "Not enough data" — not
 * "Out of range", which would be a claim the simulation never made.
 */
import type { HealthBand } from "../engine/score/position-health.js";

/** Short, for the line beside the score. */
export const HEALTH_BAND_WORD: Readonly<Record<HealthBand, string>> = {
  safe: "safe",
  borderline: "borderline",
  out: "out of range",
  incomplete: "incomplete",
};

/**
 * The verdict phrase. Subject: the range, never the token.
 *
 * `safe` → "In range" because the score band is reached by a position whose time
 * in range, fee coverage, drawdown and cost ratio are all good — which is what
 * being inside the threshold means. `borderline` → "At the threshold" is the
 * metaphor the product is named after. `out` → "Far from the threshold" keeps
 * that metaphor rather than switching to a red/green market verdict.
 */
export const HEALTH_BAND_VERDICT: Readonly<Record<HealthBand, string>> = {
  safe: "In range",
  borderline: "At the threshold",
  out: "Far from the threshold",
  incomplete: "Not enough data",
};
