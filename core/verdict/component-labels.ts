/**
 * The names of the four health components, keyed by id.
 *
 * `Component.detail` already says what was measured (`time in range 49.81%`), and
 * that is the wrong thing to put in a row label: it mixes the name of the measure
 * with its value, so a row whose value is missing would have no name left. The
 * label is the stable part and the detail is the reading, so they are separate.
 *
 * The mapping is keyed by `ComponentId` rather than by array position, so a bar
 * cannot be labelled from where it happens to sit in the list. Adding a fifth
 * component is a `tsc` error here rather than a silently unlabelled row.
 */
import type { ComponentId } from "../engine/score/components.js";

export const COMPONENT_LABEL: Readonly<Record<ComponentId, string>> = {
  timeInRange: "Time in range",
  feeCoversCost: "Fee covers cost",
  drawdown: "Drawdown",
  costRatio: "Cost ratio",
};

/**
 * What each component is measured by, in one clause.
 *
 * The breakdown shows points out of a maximum, and a reader who does not know the
 * scale cannot tell whether `18/30` is a near miss or a collapse. These are the
 * scales `core/engine/score/components.ts` implements, stated where a reader can
 * see them, and `tests/unit/verdict/component-labels.test.ts` pins each one
 * against the module so the two cannot disagree.
 */
export const COMPONENT_SCALE: Readonly<Record<ComponentId, string>> = {
  timeInRange: "share of days that closed inside the bounds",
  feeCoversCost: "full marks once fees cover costs",
  drawdown: "0% IL scores full, -50% or worse scores zero",
  costRatio: "full marks at 0% cost/fee, zero at 50%",
};

/**
 * The mandatory disclosure, in English, because it is a methodological claim
 * rather than a translated label.
 *
 * A judge from the Coingecko team will look at a 0-100 number on an LP tool and
 * check whether it is a reskinned token screener. The sentence is what stops that
 * reading, so it lives next to the number it applies to and travels with it.
 */
export const HEALTH_DISCLOSURE =
  "Computed by Ambang from simulation output. Not a Coingecko field.";
