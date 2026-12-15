/**
 * What each comparability verdict means.
 *
 * ## Why this is its own module
 *
 * `CrossVenuePanels` was at the architecture line limit, and the line is a proxy for "this file
 * answers more than one question". The panels answer "what does a reader need to know here"; the
 * legend answers a different one — "what does this word mean" — and its content is a table of
 * five fixed definitions plus one standing caveat. Nothing about it depends on the comparison in
 * hand, so it does not belong in the module that renders one.
 *
 * ## Why the caveat is inside the legend and not beside the table
 *
 * The five definitions are the only place the page uses the words *comparable*, *partial* and
 * *insufficient data*, so the sentence that limits what they can be taken to mean belongs with
 * them. A reader who scrolls past a table of verdicts and stops at the legend must not be able to
 * read the verdicts as more than they are.
 */
import { COMPARABILITY_LABEL } from "./cross-venue-comparability.js";
import type { Comparability } from "./cross-venue-comparability.js";

/** The verdicts, in the order a reader is most likely to meet them. */
const ENTRIES: readonly Comparability[] = [
  "comparable",
  "partial",
  "not-comparable",
  "insufficient-data",
  "unverified-identity",
];

const LEGEND: Readonly<Record<Comparability, string>> = {
  comparable: "Every pool reports it in the same unit over the same window.",
  partial: "Comparable across the pools that report it; at least one does not.",
  "not-comparable": "The pools report it in different units or over different windows.",
  "insufficient-data":
    "Fewer than two pools report it, or a required dimension (unit or window) was not recorded, so the figures cannot be shown to be one measurement.",
  "unverified-identity": "The token mints could not be matched, so nothing here is compared.",
};

/** The legend, as a definition list under its own heading. */
export function ComparisonLegend() {
  return (
    <div className="research-comparison-legend">
      <h3 className="research-comparison-legend__title">What each verdict means</h3>
      <dl>
        {ENTRIES.map((verdict) => (
          <div key={verdict}>
            <dt>{COMPARABILITY_LABEL[verdict]}</dt>
            <dd>{LEGEND[verdict]}</dd>
          </div>
        ))}
      </dl>
      <p className="ui-hint">
        A matching ticker is not proof that two pools hold the same token. Market data never
        authorizes simulation or a trading decision, and a missing value is shown as missing,
        never as zero. A metric whose figures cannot be shown to be one measurement prints no
        number at all.
      </p>
    </div>
  );
}
