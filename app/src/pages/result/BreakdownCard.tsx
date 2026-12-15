/**
 * The P&L breakdown card: the ring, or the reason the ring cannot be drawn.
 *
 * ## Why the unavailable branch keeps the card
 *
 * When the fee income did not cover the loss, `plBreakdown` returns the reason instead of slices.
 * Rendering nothing there would leave a hole where the mockup has a card, and a reader comparing
 * the two would conclude the breakdown was omitted rather than that it does not close. The card
 * stays, with its heading and the sentence.
 *
 * ## Why the centre is built here and not passed in as a string
 *
 * `Donut` takes a `ReactNode` centre because the centre is two pieces of type — the figure at the
 * display size and its label at the small one — and a single pre-joined string would force the
 * donut to pick a size for both. Building it here keeps `Donut` a drawing component with no
 * opinion about type scale.
 */
import { Donut } from "../../components/charts/Donut.js";
import { Icon } from "../../components/Icon.js";
import { plBreakdown } from "./pl-breakdown.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";

export function BreakdownCard({ output }: { readonly output: SimulateOutput }) {
  const breakdown = plBreakdown(output.summary);

  return (
    <section className="ui-card" aria-labelledby="breakdown-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="breakdown-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="pie" />
          </span>
          Where the fee income went
        </h2>
      </div>

      {breakdown.kind === "unavailable" ? (
        <p className="ui-hint ui-hint--muted">{breakdown.reason}</p>
      ) : (
        <>
          <Donut
            slices={breakdown.slices}
            summary={breakdown.caption}
            centre={
              <>
                <span className="donut__value num">{breakdown.centreValue}</span>
                <span className="donut__label">{breakdown.centreLabel}</span>
              </>
            }
          />
          <p className="ui-hint ui-hint--muted">{breakdown.caption}</p>
        </>
      )}
    </section>
  );
}
