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
import { assumptionLines } from "../../../../core/format/assumption-lines.js";
import { APP_CONFIG } from "../../state/app-config.js";
import { costPanel } from "./cost-panel-lines.js";
import { CostPanelView } from "./CostPanelView.js";
import { FigureList } from "./figure-list.js";
import { resultFigures } from "./result-figures.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export function ResultFigures({
  output,
  params,
  snapshot,
}: {
  readonly output: SimulateOutput;
  readonly params: SimParams;
  readonly snapshot: Snapshot;
}) {
  // The config the engine was run with, so the slippage the cost line names is the
  // slippage the engine charged. Reaching for a different config here would make the
  // line describe a run that did not happen.
  const lines = assumptionLines({ output, params, snapshot, config: APP_CONFIG });

  if (!lines.ok) {
    return (
      <p className="result-card__blocked" role="status">
        {lines.reason} The figures are withheld rather than shown without the
        assumptions they were computed under.
      </p>
    );
  }

  return (
    <>
      <FigureList figures={resultFigures({ output, assumptions: lines.input })} />
      <CostPanelView panel={costPanel({ output, params, snapshot, config: APP_CONFIG })} />
    </>
  );
}
