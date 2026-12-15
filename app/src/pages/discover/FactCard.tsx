/**
 * One of the design's three fact cards: a heading, and a short list of labelled readings.
 *
 * ## Why a `dl` and not a table
 *
 * These rows are term/definition pairs, not comparable figures in named columns: nothing is
 * summed, nothing is sorted, and there is no header row. A definition list is what the markup
 * means, and a screen reader announces each pair as a pair rather than reading six unrelated
 * cells.
 *
 * ## Why an absent reading is a sentence and not a dash
 *
 * `—` with the reason in a `title` is the defect the whole product is built against: the reason
 * is invisible to touch, to keyboard, and to a screen reader, so the reader is left holding a
 * dash. Here the reason is printed in the value's own place, in the muted italic the product uses
 * for an absence everywhere else, so the row is the same height and the same shape and says
 * something true.
 *
 * ## Why the note is a second `dd`
 *
 * The note qualifies the reading rather than restating it: "traded volume, not liquidity" is what
 * keeps `$1 M` from being read as depth. It sits under the value in the smaller step, the same
 * arrangement `.ui-kpi__note` uses, so the two card types read as one system.
 */
import { Icon } from "../../components/Icon.js";
import type { IconName } from "../../components/Icon.js";
import type { Fact } from "./pool-facts.js";

export function FactCard({
  title,
  icon,
  id,
  facts,
  children,
}: {
  readonly title: string;
  readonly icon: IconName;
  /** The heading's id, so the section can be labelled by it. */
  readonly id: string;
  readonly facts: readonly Fact[];
  /** Anything that belongs above the list and is not a label/value pair. */
  readonly children?: React.ReactNode;
}) {
  return (
    <section className="ui-card fact-card" aria-labelledby={id}>
      <div className="ui-card__head">
        <h2 className="ui-card__title" id={id}>
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name={icon} />
          </span>
          {title}
        </h2>
      </div>

      {children}

      <dl className="fact-list">
        {facts.map((fact) => (
          <FactRow key={fact.label} fact={fact} />
        ))}
      </dl>
    </section>
  );
}

function FactRow({ fact }: { readonly fact: Fact }) {
  return (
    <div className="fact-list__row">
      <dt className="fact-list__label">{fact.label}</dt>
      <dd className="fact-list__value">
        {fact.value === null ? (
          <span className="fact-list__absent">{fact.absent ?? "Not reported"}</span>
        ) : (
          <span className="num">{fact.value}</span>
        )}
        {fact.note === undefined ? null : <span className="fact-list__note">{fact.note}</span>}
      </dd>
    </div>
  );
}
