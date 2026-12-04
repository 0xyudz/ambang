/**
 * Where a reader goes after reading a result, as data rather than as JSX.
 *
 * ## Why this is a function and not three `<a>` tags in the card
 *
 * Two of the three links must carry the position the card just ran — the same
 * seven parameters, in the same units — or the chart they open is a chart about a
 * different position. That makes the hrefs a computed thing, and a computed href
 * is worth asserting: a link that silently dropped `width` would still render and
 * would still navigate, and the reader would compare two different positions
 * without being told.
 *
 * ## Why the chart links say "this position" and not "the best position"
 *
 * The stability screen's own finding is that survival depends on the period as much
 * as on the width: on the committed data two of six pools have no width that holds
 * across every period, and the width that does hold is not the widest one measured.
 * A link labelled "find your optimum" would promise a recommendation this product
 * deliberately does not make. The detail text states what the screen shows and
 * leaves the reading to it.
 *
 * ## Why the methodology link is here at all
 *
 * Every figure on the card is shown with its assumption, and the methodology page
 * is the full version of that claim: the formulas, the assumptions, and the things
 * the model cannot do. A reader who distrusts a number on this card should be one
 * click from the argument for it, not one search away.
 */
import { positionHref } from "../position/position-link.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/** Named so a test can assert the set without depending on order. */
export type NextStepId = "stability" | "rolling" | "methodology";

export type NextStep = {
  readonly id: NextStepId;
  readonly href: string;
  readonly label: string;
  readonly detail: string;
};

export type NextStepRequest = {
  readonly pool: string;
  readonly date: string;
  readonly params: SimParams;
};

/**
 * The three doors out of a result, in the order a reader is likely to want them.
 *
 * Stability and rolling carry the position; methodology does not, because it is not
 * about this position — it is about how any position is computed. Sending the
 * parameters there would suggest the page could answer a question about them.
 *
 * ## Why stability comes first
 *
 * The card above has just reported one number from one window. The most important
 * thing a reader can learn next is that the number depends on which window it came
 * from, and that is what the stability screen measures. Putting it first is the
 * ordering the thesis asks for: the result is the claim, stability is how much of
 * the claim is luck.
 */
export function nextSteps(request: NextStepRequest): readonly NextStep[] {
  return [
    {
      id: "stability",
      href: positionHref("stability", request),
      label: "See how much depends on the window",
      detail:
        "This exact position re-run from every starting point the snapshot holds, at " +
        "five period lengths, so you can see which widths survived all of them.",
    },
    {
      id: "rolling",
      href: positionHref("rolling", request),
      label: "See every entry date",
      detail:
        "The same position entered on each date in the window, counted by outcome, " +
        "so one unlucky entry cannot stand in for the whole period.",
    },
    {
      id: "methodology",
      href: "#/methodology",
      label: "How these figures are computed",
      detail:
        "The six formulas in the order the computation runs, the assumption behind " +
        "every figure above, and what the model cannot do.",
    },
  ];
}
