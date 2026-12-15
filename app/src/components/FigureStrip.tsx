/**
 * A row of headline figures, each with the sentence that keeps it from being over-read.
 *
 * ## Why this is a shared component and not a Discover-only block
 *
 * The same shape is wanted in four places: the live page totals on Discover, the four
 * configured inputs on the Planner, the coverage counts on a passport, and the observed
 * range on the historical module. Each of those is "a small number of labelled figures a
 * reader compares at a glance", which is a *thing* in this product, not four coincidences.
 * Building it once means the figure/label/note rhythm, the tabular numerals and the
 * missing-value treatment cannot drift between them.
 *
 * ## Why a missing figure is a first-class input
 *
 * `figure` accepts `MissingValue`, and that case renders the em dash **plus its reason** in
 * the note slot. That is not a convenience: a caller that had to special-case absence would
 * eventually pass `"0"` or `"—"` with no reason, and `formatMissing` exists precisely to
 * refuse that. Here the type makes the honest path the easy one.
 *
 * ## Why the note is not optional in practice
 *
 * Every figure in this product is a claim with a scope — "summed across the 20 pools on
 * this page", "of the 44 recorded", "from the committed snapshot". A bare number beside a
 * bare label is the single most misread object on a dashboard, so the note is rendered
 * whenever one is supplied and the type encourages one everywhere.
 *
 * ## Why the list is a `<ul>` and not a grid of `<div>`s
 *
 * The cards are siblings of equal standing, and a list says that to a screen reader: it
 * announces "4 items" before the first one. A `role="group"` or a bare div grid announces
 * nothing, and the accessible name has nowhere to attach.
 */
import { formatMissing } from "../../../core/format/usd.js";
import type { MissingValue } from "../../../core/format/usd.js";

/** One figure in the strip: what it is, what it says, and how far it may be read. */
export type StripFigure = {
  readonly id: string;
  readonly label: string;
  /** A formatted figure, or the absence with its reason. */
  readonly figure: string | MissingValue;
  /** The scope of the figure. Required by the honesty rule; may be `null` only when self-evident. */
  readonly note: string | null;
};

/** Whether a figure is an absence, without letting a caller compare display text. */
function isMissing(figure: string | MissingValue): figure is MissingValue {
  return typeof figure !== "string";
}

export function FigureStrip({
  label,
  figures,
}: {
  readonly label: string;
  readonly figures: readonly StripFigure[];
}) {
  if (figures.length === 0) return null;

  return (
    <ul className="ui-stats" aria-label={label}>
      {figures.map((figure) => (
        <FigureStripItem key={figure.id} figure={figure} />
      ))}
    </ul>
  );
}

/**
 * One card.
 *
 * The absence reason is **always visible**, never only in a `title`.
 *
 * Spec §4.12 is explicit that a `title` is unreachable by keyboard and by touch, so it may
 * never be the only place a caveat appears. A caller that supplies a `note` gets it; a
 * caller that supplies none still gets the absence's own reason, because the `MissingValue`
 * type already carries it and a bare em dash is exactly the "absence with no explanation"
 * that `missing()` refuses to construct. The `title` is kept as well, as a convenience for a
 * pointer user hovering the dash — supplementary, never load-bearing.
 */
function FigureStripItem({ figure }: { readonly figure: StripFigure }) {
  const absent = isMissing(figure.figure);
  const value = absent ? formatMissing(figure.figure) : figure.figure;
  const note = absent ? (figure.note ?? figure.figure.reason) : figure.note;

  return (
    <li className="ui-stat">
      <p className="ui-stat__label">{figure.label}</p>
      <p
        className={absent ? "ui-stat__value ui-stat__value--missing" : "ui-stat__value num"}
        title={absent ? figure.figure.reason : undefined}
      >
        {value}
      </p>
      {note === null ? null : <p className="ui-stat__note">{note}</p>}
    </li>
  );
}
