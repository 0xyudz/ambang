/**
 * The right-hand column: what this configuration would mean, before it is run.
 *
 * ## Why the design's three summary cards are replaced by measured facts
 *
 * The sheet's "Position Summary" prints Expected Yield, Impermanent Loss and Fee Income as
 * per-centages with arrows. Every one of those is a *result*: it needs the engine to run over the
 * window, and this screen's whole premise is that nothing has been run yet. Printing a number there
 * would mean running the simulation before the reader pressed Run, which is the one thing the
 * screen promises not to do.
 *
 * What the screen *can* state is what the configuration resolves to without the engine: how much of
 * the window sat inside the bounds, and what share of the pool the position would be. Each is a
 * measurement of the committed file or arithmetic on it — neither is a forecast.
 *
 * ## Why the bounds are not here
 *
 * They are the width field's own output, printed under it in the configuration panel where the
 * reader is looking while they drag the slider. Repeating them in this column would be the same two
 * prices twice, one column apart.
 */
import { Icon } from "../../components/Icon.js";
import { Figure } from "./Figure.js";
import { COMMITTED_WORDS } from "./sizing-subject.js";
import { summaryReadings } from "./summary-readings.js";
import type { ShareReading } from "./share-reading.js";
import type { SeriesWords } from "./sizing-subject.js";
import type { WidthContext } from "./width-context.js";

export function SummaryCard({
  inRange,
  shareOfPool,
  words = COMMITTED_WORDS,
}: {
  /** The share of the window inside the bounds, or `null` when it cannot be measured. */
  readonly inRange: WidthContext | null;
  /** The position's share of the pool, already formatted, or `null` with a reason. */
  readonly shareOfPool: ShareReading;
  /** The vocabulary of the series: the note names the window's own unit. */
  readonly words?: SeriesWords;
}) {
  return (
    <section className="ui-card config-card" aria-labelledby="summary-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="summary-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="chart" />
          </span>
          What this configuration means
        </h2>
      </div>

      <dl className="config-figures">
        {summaryReadings(inRange, shareOfPool, words).map((entry) => (
          <Figure key={entry.label} {...entry} />
        ))}
      </dl>
    </section>
  );
}
