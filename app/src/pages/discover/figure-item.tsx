/**
 * One labelled figure, shared by the Discover card and the pool detail record.
 *
 * ## Why this moved out of `PoolCard`
 *
 * Pool Detail shows the same five figures as the card, on the same grid. Copying the
 * component would let the two drift: a card that italicised a missing fee and a detail
 * page that printed it upright is a small difference that makes the two screens look like
 * two products. One component, one rule: a missing figure is muted and italic with its
 * reason attached, because an absence is not an error.
 *
 * ## Why a figure may carry a `note`
 *
 * The fee tier's provenance ("a typical tier for this venue") is a sentence, not a
 * number, and inside a five-up row it made one cell three times the width of its
 * neighbours — which on a phone wrapped to three lines and left the row ragged. The note
 * renders as a caption under the value, so the number stays a number and the claim stays
 * attached to it. A missing figure never takes a note: the dash already carries its
 * reason, and two explanations for one absence read as two problems.
 */
import { formatMissing } from "./figures.js";
import type { Figure } from "./figures.js";

/** Provenance for the one figure whose meaning is easy to misread. */
export const VOLUME_HINT = "Volume of the last day stored in the snapshot, not a live figure.";

export function FigureItem({
  label,
  figure,
  hint,
  note,
  wide = false,
}: {
  readonly label: string;
  readonly figure: Figure;
  /** A `title` for a figure whose provenance needs one sentence. */
  readonly hint?: string;
  /** A caption under the value: where it came from, or what qualifies it. */
  readonly note?: string | null;
  /**
   * Whether the cell may take a whole row when the grid narrows.
   *
   * A figure carrying a caption needs about twice the width of a bare number to keep that
   * caption on one line. On a phone it spans the row rather than wrapping `(a typical tier
   * for this venue)` into three lines under a two-line-tall number, which is what made the
   * row ragged in the first place.
   */
  readonly wide?: boolean;
}) {
  const className =
    typeof figure === "string" ? "ts-comp__value" : "ts-comp__value ts-comp__value--missing";
  // A note qualifies a figure that exists. Beside a dash it would be a second reason.
  const caption = typeof figure === "string" ? (note ?? null) : null;
  const itemClass = wide ? "ts-comp__item ts-comp__item--wide" : "ts-comp__item";

  return (
    <div className={itemClass}>
      <p className="ts-comp__label">{label}</p>
      <p className={className}>
        {hint === undefined ? renderFigure(figure) : <span title={hint}>{renderFigure(figure)}</span>}
      </p>
      {caption === null ? null : <p className="ts-comp__note">{caption}</p>}
    </div>
  );
}

function renderFigure(figure: Figure) {
  if (typeof figure === "string") return figure;
  return <span title={figure.reason}>{formatMissing(figure)}</span>;
}
