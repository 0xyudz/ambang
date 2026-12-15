/**
 * The "Price Range" block: the two prices the width becomes, and the bar that places them.
 *
 * ## Why the bounds are printed under the width field
 *
 * This is the screen's whole reason for existing. A width of "±10%" is not a decision until it
 * reads as two prices, and the translation has to happen while the slider is still moving — not on
 * the next page. The design sheet draws the pair of bound boxes and the bar beneath them in one
 * block, and the block is the answer to the field directly above it.
 *
 * ## Why the bar is in the same block as the numbers
 *
 * The two prices are exact and the bar is what makes them a judgement: `$0.90` to `$1.10` is a tight
 * range or a wide one only against the prices the window actually traded. Splitting them into two
 * cards would put a picture in one place and the numbers it explains in another.
 *
 * ## Why the block states its own absence
 *
 * When the width has no valid range — a 0% half-width, a width the engine refuses — there are no
 * bounds to draw and no bar to draw them on. The block keeps its heading and prints the reason, so
 * a reader sees *that* the range failed and *why*, rather than a heading over a blank.
 */
import { Figure } from "./Figure.js";
import { Icon } from "../../components/Icon.js";
import { RangeBar } from "./RangeBar.js";
import { boundsReadings } from "./summary-readings.js";
import { COMMITTED_WORDS } from "./sizing-subject.js";
import type { BoundsPreviewResult } from "./bounds-preview.js";
import type { SeriesWords } from "./sizing-subject.js";

export function BoundsBlock({
  preview,
  words = COMMITTED_WORDS,
}: {
  readonly preview: BoundsPreviewResult;
  /** The vocabulary of the series: the spot note names what the last close belongs to. */
  readonly words?: SeriesWords;
}) {
  return (
    <section className="config-range" aria-labelledby="config-range-heading">
      <h3 className="config-range__title" id="config-range-heading">
        <span className="config-range__icon" aria-hidden="true">
          <Icon name="scale" />
        </span>
        Price range
      </h3>

      <dl className="config-figures config-figures--pair">
        {boundsReadings(preview).map((entry) => (
          <Figure key={entry.label} {...entry} />
        ))}
      </dl>

      <RangeBar preview={preview} words={words} />
    </section>
  );
}
