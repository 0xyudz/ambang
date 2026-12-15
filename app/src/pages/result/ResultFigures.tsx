/**
 * The card's figures, or the reason they are withheld.
 *
 * ## Why this is its own component
 *
 * It is one claim with two branches, and the branch is the whole argument: either every
 * figure has an assumption line under it, or no figure is shown at all. Keeping it apart
 * from the card means the card reads as verdict → figures → qualifications → links →
 * receipt, and the rule that a figure never appears without its assumption is stated in
 * a file named after that rule rather than buried in a long render.
 *
 * ## Why the figures arrive already resolved
 *
 * `figuresView` calls `assumptionLines` once for the whole screen — the performance card
 * prints the four money figures as cards and this panel prints all seven with their lines, and
 * both must come from one derivation. This component therefore takes the resolved view rather
 * than the three values it would need to derive it again.
 *
 * ## Why the cost panel lives here rather than in `ResultPanels`
 *
 * The panel breaks down `entryCost`, and the pool's tier and the slippage estimate it
 * needs are the same two values `assumptionLines` already resolved. Passing them on
 * means the panel and the figures above it cannot disagree about which run they
 * describe. Putting it in `ResultPanels` would make it resolve those values a second
 * time, from a second place, which is how the two drift.
 *
 * It is rendered *after* the figures because it qualifies them: a reader meets the
 * entry cost first, then what is inside it.
 *
 * ## Why the withheld branch is a `role="status"` paragraph
 *
 * A card that silently renders three of seven figures, or that renders an empty space
 * where figures belong, is indistinguishable from one whose numbers were fine. The
 * status role makes the reason reach a screen reader as an announcement rather than as
 * body text the reader may never reach.
 */
import { CostPanelView } from "./CostPanelView.js";
import { FigureList } from "./figure-list.js";
import type { FiguresView } from "./figures-view.js";

export function ResultFigures({ view }: { readonly view: FiguresView }) {
  if (view.kind === "withheld") {
    return (
      <p className="result-card__blocked" role="status">
        {view.reason} The figures are withheld rather than shown without the assumptions they
        were computed under.
      </p>
    );
  }

  return (
    <>
      <FigureList figures={view.figures} />
      <CostPanelView panel={view.costs} />
    </>
  );
}
