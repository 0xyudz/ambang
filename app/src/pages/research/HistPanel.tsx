/**
 * The card shell the Historical Market Analysis bands share, and the figure list inside it.
 *
 * ## Why a local shell rather than `.ui-card` at every call site
 *
 * Every card on this page has the same four parts: an icon, a title, an optional tag on the right
 * edge of the head, and a body. Writing that four times is how one of them ends up with the tag
 * under the title instead of beside it — which is exactly what the design sheets do not do.
 *
 * ## Why the figures are a `dl` and not the `.research-stats` strip
 *
 * The strip is a row of tiles, and the design's four lower panels are 250px wide: four tiles in
 * one would each be 50px and every label would wrap to three lines. These panels put two or three
 * label/value rows under their headline figure, which is the design's own arrangement.
 */
import type { ReactNode } from "react";

export type HistFact = { readonly label: string; readonly value: string };

export type HistPanelProps = {
  readonly id: string;
  readonly title: string;
  readonly icon: ReactNode;
  /** The word on the right edge of the head, when the card needs one. */
  readonly tag?: string;
  readonly children: ReactNode;
};

export function HistPanel({ id, title, icon, tag, children }: HistPanelProps) {
  return (
    <section className="ui-card hist-panel" aria-labelledby={`hist-${id}-heading`}>
      <div className="ui-card__head">
        <h2 className="ui-card__title" id={`hist-${id}-heading`}>
          <span className="ui-card__icon" aria-hidden="true">
            {icon}
          </span>
          {title}
        </h2>
        {tag === undefined ? null : <span className="ui-tag">{tag}</span>}
      </div>

      {children}
    </section>
  );
}

/**
 * The labelled figures under a panel's headline.
 *
 * A `<dl>` because each row is a term and its value, and a reader navigating by structure should
 * hear the pair rather than a run of loose text. A value is never blank: a caller with nothing to
 * print says so in words, and the type has no branch that renders an empty `<dd>`.
 */
export function FactList({ facts }: { readonly facts: readonly HistFact[] }) {
  return (
    <dl className="hist-facts">
      {facts.map((fact) => (
        <div className="hist-facts__row" key={fact.label}>
          <dt className="hist-facts__label">{fact.label}</dt>
          <dd className="hist-facts__value num">{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The headline figure of a lower panel, with the sentence that keeps it from being over-read. */
export function PanelFigure({
  value,
  absent,
  basis,
}: {
  /** The figure, already formatted, or `null` when it could not be computed. */
  readonly value: string | null;
  /** Why there is no figure. Required when `value` is null. */
  readonly absent?: string;
  readonly basis: string;
}) {
  return (
    <div className="hist-figure">
      {value === null ? (
        <p className="hist-figure__absent">{absent ?? "Not measured"}</p>
      ) : (
        <p className="hist-figure__value num">{value}</p>
      )}
      <p className="hist-figure__basis">{basis}</p>
    </div>
  );
}
