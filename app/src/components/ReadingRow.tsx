/**
 * A row of figures inside a card: a label, a figure, and the sentence that scopes it.
 *
 * ## Why this is not `KpiRow`
 *
 * `KpiRow` draws a bordered card per figure, which is right when four figures are four
 * independent readings standing on a page of their own — the top of Discover, Pool Detail,
 * Intelligence. This strip is the other shape: the figures sit *inside* a card, above the chart
 * they are drawn from, and the mockups set them as plain columns. Four bordered cards inside a
 * bordered card is a frame in a frame, and at the 2fr column's width each one would be about
 * 150px, which wraps every scope line to five lines.
 *
 * So the data contract is `Kpi`'s — one type, one formatter, no second path — and only the
 * surface differs. That is the distinction `Kpi`'s own docstring draws between a card and a
 * strip.
 *
 * ## Why an absence is a sentence here too
 *
 * A dash with no explanation reads as a blank, and the reason is already in `absent`. The note
 * underneath stays, because it is the scope sentence the product requires beside every figure.
 *
 * ## Why the row collapses to one column at 560px
 *
 * At 390px a four-up row gives each cell 78px, which sets `$346.51` at the display size and wraps
 * every scope line to four. Stacked, each reading keeps its own line and the hairline between
 * cells turns horizontal.
 */
import type { Kpi } from "./Kpi.js";

export function ReadingRow({ items }: { readonly items: readonly Kpi[] }) {
  if (items.length === 0) return null;

  return (
    <dl className="ui-readings">
      {items.map((item) => (
        <div className="ui-readings__cell" key={item.label}>
          <dt className="ui-readings__label">
            {item.icon === undefined ? null : (
              <span className="ui-readings__icon" aria-hidden="true">
                {item.icon}
              </span>
            )}
            {item.label}
          </dt>
          <dd className="ui-readings__value">
            {item.value === null ? (
              <span className="ui-readings__absent">{item.absent ?? "Not reported"}</span>
            ) : (
              <span className="num">{item.value}</span>
            )}
          </dd>
          <dd className="ui-readings__note">{item.note}</dd>
        </div>
      ))}
    </dl>
  );
}
