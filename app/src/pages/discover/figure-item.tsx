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
 */
import { formatMissing } from "./figures.js";
import type { Figure } from "./figures.js";

/** Provenance for the one figure whose meaning is easy to misread. */
export const VOLUME_HINT = "Volume of the last day stored in the snapshot, not a live figure.";

export function FigureItem({
  label,
  figure,
  hint,
}: {
  readonly label: string;
  readonly figure: Figure;
  /** A `title` for a figure whose provenance needs one sentence. */
  readonly hint?: string;
}) {
  const className =
    typeof figure === "string" ? "ts-comp__value" : "ts-comp__value ts-comp__value--missing";

  return (
    <div className="ts-comp__item">
      <p className="ts-comp__label">{label}</p>
      <p className={className}>
        {hint === undefined ? renderFigure(figure) : <span title={hint}>{renderFigure(figure)}</span>}
      </p>
    </div>
  );
}

function renderFigure(figure: Figure) {
  if (typeof figure === "string") return figure;
  return <span title={figure.reason}>{formatMissing(figure)}</span>;
}
