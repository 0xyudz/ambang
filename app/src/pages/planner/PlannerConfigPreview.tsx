/**
 * The sheet's "Position Configuration" panel: the position the form would open with.
 *
 * ## Why this is a preview and not the form
 *
 * The design sheet's right-hand panel *is* the position form — a range, a size and a Run control.
 * This page cannot be that form: the form is a screen of its own, and two editable copies of one
 * position is how a reader ends up running something other than what they typed.
 *
 * What it can do is show the position the product would open with, computed the way the form
 * computes it. `planPreview` builds the parameters with `defaultPosition`, turns the width into
 * two prices with `previewBounds` against the same entry candle the engine uses, and states the
 * pool share with `shareReading`. Every number here is the number the form will show.
 *
 * ## Why the fee tier can refuse the whole preview
 *
 * `defaultPosition` returns `null` when the venue has no recorded tier and no configured typical
 * one — true of this repository's committed PancakeSwap pool. A preview built anyway would have to
 * invent a fee, and a fee is what the run charges. So the absence travels up and the panel says
 * why, in place of the range.
 *
 * ## Why the tabs are gone
 *
 * The sheet's Range / Strategy / Advanced tabs each open a different part of the form. Two of those
 * three have no content in this build — there is no strategy switch and no advanced block on the
 * sizing screen — so rendering the tabs would offer three doors of which two lead nowhere.
 *
 * ## Why there is no button here
 *
 * The page's one door to the form is the select bar's `Start planning` at the top, and this panel
 * used to carry a second one pointing at the same href. Measured in the browser, `#/planner` held
 * three links to `#/size?pool=…`: the bar's CTA, this panel's `Open the position form`, and the
 * `Size a position` step inside the results panel. One destination offered three times reads as
 * three different actions, and the two lower copies sat beside figures that are previews, so a
 * reader could reasonably think each opened something different.
 *
 * The bar keeps the door, because that is where the design puts it and because it is the row that
 * names the pool. This panel keeps the preview and says, in its hint, where the form is.
 */
import { Icon } from "../../components/Icon.js";
import { Figure } from "../configurator/Figure.js";
import { RangeBar } from "../configurator/RangeBar.js";
import { boundsReadings, summaryReadings } from "../configurator/summary-readings.js";
import { widthContext } from "../configurator/width-context.js";
import { planPreview } from "./plan-preview.js";
import type { PlanPreview } from "./plan-preview.js";
import type { WidthContext } from "../configurator/width-context.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export function PlannerConfigPreview({
  snapshot,
}: {
  readonly snapshot: Snapshot;
}) {
  const plan = planPreview(snapshot);
  const inRange = widthContext(snapshot.series.day, plan.widthPct, plan.lookback);

  return (
    <section className="ui-card planner-config" aria-labelledby="planner-config-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="planner-config-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="scale" />
          </span>
          Position configuration
        </h2>
        <span className="ui-tag">
          {`${String(plan.widthPct)}% wide · ${String(plan.lookback)}-day window`}
        </span>
      </div>

      <PlanFigures plan={plan} inRange={inRange} />

      {plan.blocked === null ? null : <p className="planner-config__blocked">{plan.blocked}</p>}

      <p className="ui-hint ui-hint--muted">
        The range and the size are the defaults the form opens with, computed from this snapshot.
        Nothing has been run, so nothing here is a return: use{" "}
        <strong>Start planning</strong> above to change them.
      </p>
    </section>
  );
}

/** The four figures and the bar: the range the width becomes, then what it would mean. */
function PlanFigures({
  plan,
  inRange,
}: {
  readonly plan: PlanPreview;
  readonly inRange: WidthContext | null;
}) {
  return (
    <>
      <dl className="config-figures config-figures--pair">
        {boundsReadings(plan.bounds).map((entry) => (
          <Figure key={entry.label} {...entry} />
        ))}
      </dl>

      <RangeBar preview={plan.bounds} />

      <dl className="config-figures">
        {summaryReadings(inRange, plan.share).map((entry) => (
          <Figure key={entry.label} {...entry} />
        ))}
      </dl>
    </>
  );
}
