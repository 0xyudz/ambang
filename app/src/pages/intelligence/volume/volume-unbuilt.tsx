/**
 * The Volume by Price panels this build cannot fill, each with the reason it cannot.
 *
 * ## Why these are data and not JSX in the page
 *
 * The page is over its line budget with the four branches it already has, and a list of four
 * panels with four long reasons is the largest block in the file that no branch touches. Moving
 * it here also puts the four refusals side by side, where a reader can see that they are four
 * different kinds of gap — a method that does not exist, a dataset that was never recorded, and
 * a comparison that needs evidence no single pool's tape holds.
 *
 * ## Why "busiest price" is not repeated here
 *
 * The mockup's point of control is rendered as a real figure in the KPI row, because it is a
 * direct reading of the recording. Its *value area* is not, and the two must not be confused:
 * the first is where the most volume traded, the second is a range grown outward by a rule.
 * Only the second is missing, so only the second appears below.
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

export const VOLUME_UNBUILT: readonly UnbuiltPanel[] = [
  {
    title: "Value area",
    icon: <Icon name="grid" />,
    kind: "no-method",
    reason:
      "A value area is the price range holding a chosen percentage of the day's volume, grown " +
      "outward from the busiest price by a rule that has to be picked in advance. Ambang has no " +
      "such function, and picking a percentage and a growth rule on this screen would be " +
      "inventing the method the panel is named after.",
  },
  {
    title: "Support and resistance levels",
    icon: <Icon name="shield" />,
    kind: "no-method",
    reason:
      "A level that price is expected to hold needs resting orders or a tested reaction, and the " +
      "tape records neither: it records trades that already happened. The busiest price above is " +
      "where volume went, which is a different claim and the only one this recording supports.",
  },
  {
    title: "Volume across the window",
    icon: <Icon name="chart" />,
    kind: "no-data",
    reason:
      "A window of 30 or 90 days would need a tape for each of those days. Recordings are taken " +
      "one day per pool and the committed set holds two, so a multi-day profile would be one " +
      "day's shape repeated under a longer label.",
  },
  {
    title: "Volume by venue",
    icon: <Icon name="building" />,
    kind: "no-method",
    reason:
      "The tape is one pool's own trades. Attributing volume to venues would need every " +
      "comparable pool's tape for the same day and a rule for which pools belong to the set — " +
      "Ambang has neither, so a venue split here would be a guess dressed as a measurement.",
  },
];
