/**
 * The range as a bar: the window's price envelope, with the two bounds and the spot on it.
 *
 * ## Why a bar and not another table
 *
 * The bounds are already printed as three labelled rows. A reader can read `$0.90` and `$1.10` and
 * still not know whether that is a tight range or a wide one for this pool — the numbers only
 * become a decision when they are seen against the prices the window actually traded. The design
 * sheet draws exactly this, and it is the one part of that sheet's position-configuration panel
 * that answers a question the table cannot.
 *
 * ## Why the marks are labelled
 *
 * A dot on a bar is a position without a value. Each mark carries its own price underneath, so the
 * bar can be read to the cent without hovering anything — the product rule that a number a reader
 * needs is never behind a pointer.
 *
 * ## Why the shaded band is the range and not the envelope
 *
 * The envelope is context; the range is the claim. Shading the band states "this is what you
 * chose" against the bar's own axis, and the two markers at its edges are the bounds that produce
 * it. Shading the whole envelope would shade the context and leave the decision unmarked.
 */
import { formatUsdPrice } from "../../../../core/format/usd.js";
import { bandOf, rangeBarGeometry } from "./range-bar.js";
import { COMMITTED_WORDS } from "./sizing-subject.js";
import type { BoundsPreviewResult } from "./bounds-preview.js";
import type { SeriesWords } from "./sizing-subject.js";

export function RangeBar({
  preview,
  words = COMMITTED_WORDS,
}: {
  readonly preview: BoundsPreviewResult;
  /** The vocabulary of the series, for the one sentence that names where the closes came from. */
  readonly words?: SeriesWords;
}) {
  if (!preview.ok) return null;

  const geometry = rangeBarGeometry(preview);
  if (geometry === null) {
    return (
      <p className="range-bar__empty">
        Every close in this window was the same price, so there is no envelope to place the bounds
        on. The bounds themselves are still the ones the table states.
      </p>
    );
  }

  const band = bandOf(geometry);

  return (
    <figure className="range-bar">
      <div className="range-bar__track" aria-hidden="true">
        <span className="range-bar__band" style={{ left: band.left, width: band.width }} />
        <Mark at={geometry.lowerAt} kind="bound" />
        <Mark at={geometry.upperAt} kind="bound" />
        <Mark at={geometry.spotAt} kind="spot" />
      </div>

      <div className="range-bar__labels" aria-hidden="true">
        <span className="range-bar__label range-bar__label--low">{formatUsdPrice(geometry.low)}</span>
        <span className="range-bar__label range-bar__label--high">
          {formatUsdPrice(geometry.high)}
        </span>
      </div>

      <figcaption className="range-bar__caption">
        {`The range against this window's own trading envelope: ${formatUsdPrice(geometry.low)} ` +
          `to ${formatUsdPrice(geometry.high)}. The band is the range you chose, its two marks ` +
          `are the bounds, and the hollow mark is the last close of the ${words.series}.`}
      </figcaption>
    </figure>
  );
}

/**
 * One mark on the track.
 *
 * A bound is a filled disc in the product's accent; the spot is a hollow ring, because it is a
 * reading rather than a decision — the same distinction the passport list draws between an
 * established classification and an open question.
 */
function Mark({ at, kind }: { readonly at: number; readonly kind: "bound" | "spot" }) {
  return (
    <span
      className={`range-bar__mark range-bar__mark--${kind}`}
      style={{ left: `${String(at * 100)}%` }}
    />
  );
}
