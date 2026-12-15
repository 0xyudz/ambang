/**
 * The Fee Quality panels this build cannot fill, each with the reason it cannot.
 *
 * ## Why these four and not a fee quality score
 *
 * The mockup's first panel is a fee quality score: one number out of a hundred saying whether the
 * fee this position earns is good. Nothing in this build computes one. A score needs a method —
 * a defined denominator, a set of cases it has been checked against, and a statement of what a
 * high score would mean — and inventing that method on a screen would be the product asserting a
 * verdict it cannot defend.
 *
 * The other three are different kinds of gap and the `kind` field says which: a method that does
 * not exist, a dataset that was never recorded, and a comparison that needs an authorized
 * simulation this screen deliberately does not run.
 */
import { Icon } from "../../../components/Icon.js";
import type { ReactNode } from "react";
import type { UnavailableKind } from "../../../components/Unavailable.js";

export type UnbuiltPanel = {
  readonly title: string;
  readonly icon: ReactNode;
  readonly kind: UnavailableKind;
  readonly reason: string;
};

export const FEE_UNBUILT: readonly UnbuiltPanel[] = [
  {
    title: "Fee quality score",
    icon: <Icon name="shield" />,
    kind: "no-method",
    reason:
      "A score out of a hundred needs a defined denominator and a set of cases it has been " +
      "checked against, and Ambang has neither. The audit beside this panel states two fees and " +
      "which way they differ; it does not grade them.",
  },
  {
    title: "Fee stability over time",
    icon: <Icon name="chart" />,
    kind: "no-data",
    reason:
      "Stability needs a tape for every day in the window. Tapes are recorded one day per pool " +
      "by hand, and the committed set holds one day for two pools, so a stability series would " +
      "be a single point.",
  },
  {
    title: "Fee fairness index",
    icon: <Icon name="scale" />,
    kind: "no-method",
    reason:
      "Fairness would compare what this position earned against what an equally-sized position " +
      "in the same band should have earned. The provider does not publish that second figure, " +
      "and the tape records filled volume as a total rather than per liquidity provider, so it " +
      "cannot be derived either.",
  },
  {
    title: "Venue fee breakdown",
    icon: <Icon name="building" />,
    kind: "no-data",
    reason:
      "A breakdown across venues needs the same position run at each comparable venue. That " +
      "comparison exists on the result screen, and it needs an authorized simulation; this " +
      "screen issues none, so there is nothing here to break down.",
  },
];
