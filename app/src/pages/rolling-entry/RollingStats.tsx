/**
 * The five numbers the rolling screen leads with.
 *
 * ## Why the figures are data and the renderer decides nothing
 *
 * `rollingStats` returns `{ label, text, note, missingReason }` per figure, so this
 * component has no branches to get wrong: it prints what it is handed. The failure
 * mode on this screen is a statistic rendered without its label, or a `null`
 * rendered as `0.00%` — a claim that the median entry broke even, which nobody
 * measured. Both are impossible here because the only absent value is the em dash
 * plus its reason.
 *
 * ## Why the note is always visible
 *
 * "5th percentile" is not self-explanatory to the person this product is for. The
 * note under each figure says what it measures in one clause, so a reader who does
 * not know the vocabulary can still read the screen. A tooltip would put the
 * explanation behind a hover, which is where the reader who needs it will not look.
 */
import type { RollingStat } from "./rolling-stats.js";

export function RollingStats({ stats }: { readonly stats: readonly RollingStat[] }) {
  return (
    <dl className="rolling-stats">
      {stats.map((stat) => (
        <div key={stat.key} className="rolling-stats__item">
          <dt className="rolling-stats__label">{stat.label}</dt>
          <dd className="rolling-stats__value num">{stat.text}</dd>
          <dd className="rolling-stats__note">
            {stat.missingReason === null ? stat.note : stat.missingReason}
          </dd>
        </div>
      ))}
    </dl>
  );
}
