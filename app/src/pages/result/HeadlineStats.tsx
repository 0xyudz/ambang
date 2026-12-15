/**
 * The four money figures, inline, at the top of the performance card.
 *
 * ## Why these are not `Kpi` cards
 *
 * `KpiRow` draws a bordered card per figure, which is right when four figures are four
 * independent readings of four different things standing on a page of their own — the top of
 * Discover, Pool Detail, Intelligence. Here they sit *inside* a card, above the chart they are
 * drawn from, and the mockup sets them as plain columns: a label, a figure, a note. Four
 * bordered cards inside a bordered card is a frame in a frame, and at the 2fr column's width
 * each one would be about 150px, which wraps every assumption line to five lines.
 *
 * So the data contract is `Kpi`'s — the same type `moneyKpis` produces, so this row cannot state
 * a figure the panel below does not — and only the surface differs. That is the distinction the
 * `Kpi` docstring already draws between a card and a strip; this is the strip, spelled for one
 * caller rather than added as a `variant` prop to the card.
 *
 * ## Why an absence is a sentence here too
 *
 * `.ui-kpi__value--missing` sets an absence in words at the small size, and the same rule holds
 * in a strip: a dash with no explanation reads as a blank, and the reason is already in
 * `absent`. The note underneath stays, because it is the scope sentence the product requires
 * beside every figure.
 */
import type { Kpi } from "../../components/Kpi.js";

export function HeadlineStats({ items }: { readonly items: readonly Kpi[] }) {
  if (items.length === 0) return null;

  return (
    <dl className="result__headline">
      {items.map((item) => (
        <div className="result__headline-cell" key={item.label}>
          <dt className="result__headline-label">{item.label}</dt>
          <dd className="result__headline-value">
            {item.value === null ? (
              <span className="result__headline-absent">{item.absent ?? "Not reported"}</span>
            ) : (
              <span className="num">{item.value}</span>
            )}
          </dd>
          <dd className="result__headline-note">{item.note}</dd>
        </div>
      ))}
    </dl>
  );
}
