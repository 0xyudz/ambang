/**
 * The two columns of the sizing screen: everything the reader can change, beside what it means.
 *
 * ## Why this is its own module
 *
 * Both columns are fed from one read of the snapshot. `tvlUsd` is the denominator of the share the
 * size field prints *and* of the share the summary card prints, so it is read once here and handed
 * to both; a second `readTvl` call inside the summary would be a second answer to one question, and
 * the two columns could disagree about the same pool.
 *
 * ## Why the fields are in a card
 *
 * The design sheet puts the configuration in a bordered panel with its own heading, and the reason
 * is not decoration: the fields, the fee and the Run control are one object — everything the reader
 * can change — and the panel's edge is what separates them from the measurements beside them,
 * which they cannot change. On the page surface the two columns read as one long form with a table
 * in the middle of it.
 *
 * ## Why the action is inside the panel and at its bottom
 *
 * It is the last thing in the sequence the panel describes: choose the inputs, choose what is
 * charged, then run. The design sheet puts it there, and it is also the only place a reader who has
 * filled the form in will look for it.
 */
import { Icon } from "../../components/Icon.js";
import { BoundsBlock } from "./BoundsBlock.js";
import { InputColumn } from "./InputColumn.js";
import { RunControl } from "./RunControl.js";
import { SummaryCard } from "./SummaryCard.js";
import { WindowChartCard } from "./WindowChartCard.js";
import { lookbackOf, widthPctOf } from "./form-window.js";
import { shareReading } from "./share-reading.js";
import { widthContext } from "./width-context.js";
import type { ReactNode } from "react";
import type { GateState } from "../../state/run-gate.js";
import type { ReviewData } from "./review-data.js";
import type { SimulationParamsState } from "./useSimulationParams.js";
import type { SizingSubject } from "./sizing-subject.js";

export function SizingColumns({
  subject,
  form,
  gate,
  review,
  runControl,
}: {
  readonly subject: SizingSubject;
  readonly form: SimulationParamsState;
  readonly gate: GateState;
  readonly review: ReviewData;
  /** The live path's estimate control, which replaces the receipted Run control. */
  readonly runControl?: ReactNode;
}) {
  const lookback = lookbackOf(form);

  return (
    <div className="configurator__grid">
      <ConfigPanel
        form={form}
        subject={subject}
        gate={gate}
        review={review}
        runControl={runControl}
      />
      <div className="configurator__aside">
        <SummaryCard
          inRange={widthContext(subject.candles, widthPctOf(form), lookback)}
          shareOfPool={shareReading(form.fields.size.raw, subject.tvlUsd)}
          words={subject.words}
        />
        <WindowChartCard
          candles={subject.candles}
          lookback={lookback}
          words={subject.words}
        />
      </div>
    </div>
  );
}

/**
 * The left-hand card: the four inputs, the range they produce, and the one action they lead to.
 *
 * ## Why the range bar is in this card and not beside the summary
 *
 * The bar is the *consequence of the width field*: it is the same range, drawn against the prices
 * the window actually traded. A reader dragging the slider watches the band move, so the control
 * and its picture belong on the same side of the screen — which is where the design sheet puts
 * them, directly under the two bound fields.
 */
function ConfigPanel({
  form,
  subject,
  gate,
  review,
  runControl,
}: {
  readonly form: SimulationParamsState;
  readonly subject: SizingSubject;
  readonly gate: GateState;
  readonly review: ReviewData;
  readonly runControl?: ReactNode;
}) {
  return (
    <section className="ui-card config-panel" aria-labelledby="config-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="config-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="grid" />
          </span>
          Position configuration
        </h2>
      </div>

      <InputColumn form={form} subject={subject} />
      <BoundsBlock preview={review.bounds} words={subject.words} />
      {runControl ?? (
        <RunControl
          form={form}
          gate={gate}
          pool={subject.pool}
          date={committedDate(subject)}
          words={subject.words}
        />
      )}
    </section>
  );
}

/**
 * The day a run would be recorded against, or the empty string for a subject that has none.
 *
 * Only the committed branch reaches the Run link: a live subject carries the `refused` gate, and
 * `RunButton` returns its withheld sentence before it reads `date`. An empty string is therefore
 * never printed — and if it ever were, `#/result` would refuse it rather than silently re-date it.
 */
function committedDate(subject: SizingSubject): string {
  return subject.origin.kind === "committed" ? subject.origin.date : "";
}
