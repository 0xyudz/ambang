/**
 * The historical observations, as a list of labelled facts.
 *
 * ## Why a definition list rather than a table
 *
 * These are independent facts about one window, not rows of comparable figures. A table
 * would imply the columns align across rows, and only the two prices do. A `dl` says what
 * each label is and what it is a claim about, which is what a reader needs before
 * choosing a width.
 *
 * ## Why a missing fact keeps its reason
 *
 * An absence and a zero are different findings, and this product must never render the
 * first as the second. A fact that could not be computed carries the sentence that says
 * why, in the value's place and as its `title` — so a reader who is scanning sees the
 * dash and one who stops gets the reason.
 */
import { formatMissing } from "../../../../core/format/usd.js";
import type { Observation } from "./historical-observations.js";

export function ObservationList({ items }: { readonly items: readonly Observation[] }) {
  return (
    <dl className="observations">
      {items.map((item) => (
        <ObservationRow key={item.id} item={item} />
      ))}
    </dl>
  );
}

/**
 * One fact: the label, the value or its reason, and what the value is a claim about.
 *
 * Split out so the missing case is a single branch in one small function rather than a
 * ternary inside a `.map` inside a render.
 */
function ObservationRow({ item }: { readonly item: Observation }) {
  const measured = typeof item.value === "string";

  return (
    <div className="observations__item">
      <dt className="observations__label">{item.label}</dt>
      <dd className={measured ? "observations__value num" : "observations__value observations__missing"}>
        {measured ? item.value : <span title={item.value.reason}>{formatMissing(item.value)}</span>}
      </dd>
      <dd className="observations__note">{measured ? item.note : item.value.reason}</dd>
    </div>
  );
}
