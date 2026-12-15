/**
 * The card's figures, resolved once, so the row above the chart and the panel below it cannot
 * disagree.
 *
 * ## Why this is a module and not a line inside `ResultFigures`
 *
 * The screen now prints the four money figures twice in two shapes: as KPI cards inside the
 * performance card, where the mockup puts them, and as assumption-lined figures in the panel
 * below. Both must be the *same* list — same values, same rounding, same assumption sentences —
 * or the page states two versions of one run.
 *
 * `assumptionLines` is the expensive half: it re-derives the slippage the engine charged from
 * the snapshot's reserve, and returns a refusal when that reserve is unusable. Calling it twice
 * would run that derivation twice and give two chances to disagree. So it is called here, once,
 * and the result is handed to both renderers.
 *
 * ## Why the withheld case is a value rather than an early return
 *
 * A card that renders three of seven figures, or an empty space where figures belong, is
 * indistinguishable from one whose numbers were fine. The refusal is a first-class outcome with
 * its own sentence, so the caller decides where to print it — here, in the panel's slot, and the
 * chart above keeps drawing because the chart does not depend on the assumption lines.
 */
import { assumptionLines } from "../../../../core/format/assumption-lines.js";
import { APP_CONFIG } from "../../state/app-config.js";
import { costPanel } from "./cost-panel-lines.js";
import { moneyKpis } from "./money-kpis.js";
import { resultFigures } from "./result-figures.js";
import type { CostPanel } from "./cost-panel-lines.js";
import type { Kpi } from "../../components/Kpi.js";
import type { ResultFigure } from "./result-figures.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export type FiguresView =
  | {
      readonly kind: "ready";
      readonly figures: readonly ResultFigure[];
      /** The four money figures, as cards. */
      readonly kpis: readonly Kpi[];
      readonly costs: CostPanel;
    }
  | { readonly kind: "withheld"; readonly reason: string };

export type FiguresViewInput = {
  readonly output: SimulateOutput;
  readonly params: SimParams;
  readonly snapshot: Snapshot;
};

export function figuresView({ output, params, snapshot }: FiguresViewInput): FiguresView {
  // The config the engine was run with, so the slippage the cost line names is the slippage the
  // engine charged. Reaching for a different config here would make the line describe a run that
  // did not happen.
  const lines = assumptionLines({ output, params, snapshot, config: APP_CONFIG });
  if (!lines.ok) return { kind: "withheld", reason: lines.reason };

  const figures = resultFigures({ output, assumptions: lines.input });

  return {
    kind: "ready",
    figures,
    kpis: moneyKpis(figures),
    costs: costPanel({ output, params, snapshot, config: APP_CONFIG }),
  };
}
