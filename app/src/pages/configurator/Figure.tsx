/**
 * One labelled reading, drawn the same way in both sizing cards.
 *
 * ## Why this is shared rather than written twice
 *
 * The bounds and the summary figures are the same object — a label, a value, a scope note — and the
 * rule that governs them is the product's strictest: an absence is a sentence, never a dash and
 * never a zero. Two copies of that branch is two chances to break it, and the one that broke would
 * be the copy nobody looked at.
 *
 * ## Why the absence is not a `title`
 *
 * A reason behind a hover is a reason a keyboard reader never meets, and a reader scanning the card
 * sees only a dash they have to interpret. The sentence is printed in the value's own place, in the
 * value's own slot, so the card's shape says "there is a reading here" and its text says why not.
 */
import type { Reading } from "./summary-readings.js";

export function Figure({ label, value, absent, note }: Reading) {
  return (
    <div className="config-figures__cell">
      <dt className="config-figures__label">{label}</dt>
      <dd className="config-figures__value">
        {value === null ? (
          <span className="config-figures__absent">{absent ?? "Not measured."}</span>
        ) : (
          <span className="num">{value}</span>
        )}
      </dd>
      {note === undefined ? null : <dd className="config-figures__note">{note}</dd>}
    </div>
  );
}
