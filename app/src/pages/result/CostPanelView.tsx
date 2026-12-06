/**
 * The cost panel: what the entry cost is made of, and what kind of claim it is.
 *
 * ## Why this is a panel and not three more figures
 *
 * The card's seven figures each answer "what is this position's number". This
 * panel answers a narrower question — "what is inside the cost figure, and which
 * parts of it are measured" — and its answer is a **sum that has to be checkable**.
 * Splitting it into figures would put the three terms in a column beside a total
 * and invite the reader to add them up in their head, which is the one thing the
 * panel exists to save them from.
 *
 * ## Why the lines do not reuse the figure class
 *
 * `.assumption` is the class the card's figure lines use, and
 * `tests/unit/app/result/result-card-render.test.tsx` counts those paragraphs to
 * prove that seven figures produce seven claims. Adding panel lines under the same
 * class would make that count a number nobody can interpret — the test would have
 * to be loosened exactly when it is most useful. The panel gets its own class with
 * the same typography, so both counts stay meaningful.
 *
 * ## Why the pool-fee row can render a dash
 *
 * When the pool's tier is unknown the row still renders, with the amount it
 * charged and a sentence saying the rate could not be checked against the pool.
 * The alternative — hiding the row — would leave a total with an unexplained
 * component, which is worse than a component whose provenance is admitted.
 */
import { formatMissing, formatUsd, missing } from "../../../../core/format/usd.js";
import type { CostComponent } from "../../../../core/format/cost-breakdown.js";
import type { CostPanel as Panel } from "./cost-panel-lines.js";

export function CostPanelView({ panel }: { readonly panel: Panel }) {
  return (
    <section className="cost" aria-label="Entry cost breakdown">
      <h2 className="cost__heading">
        Entry cost breakdown
      </h2>

      <p className="cost__disclosure">
        One leg of the entry/exit cost, taken apart. Entry and exit are the same
        expression, so the card prints them as one figure; this is what is inside
        it. The conversion cost applies a configured rate to an assumed conversion,
        not a fee the position paid to deposit.
      </p>

      <div className="cost__group" aria-label="The three terms of one entry/exit leg">
        {panel.components.map((component) => (
          <CostRow key={component.id} component={component} />
        ))}
        <p className="cost__total">
          {`Total     ${formatUsd(panel.totalUsd)} per leg \u00b7 ${
            panel.sums ? "the three terms above sum to this figure" : "the terms do not sum to this figure"
          } \u00b7 the card's entry/exit figure is ${formatUsd(panel.combinedUsd)} for both legs`}
        </p>
      </div>

      <h2 className="cost__heading">What the model assumes</h2>

      <div className="cost__group" aria-label="The cost model's assumptions">
        {panel.disclosures.map((line) => (
          <div key={line.id} className="cost__row">
            <p className="cost__amount">
              <span className="cost__label">{line.label}</span>
            </p>
            <p className="cost__line">{line.text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * One term: its label, its amount, and the claim behind it.
 *
 * A missing amount renders as the dash **with its reason**, never as `$0.00`. The
 * reason is printed rather than hidden in a title attribute, because the whole
 * rule this product follows is that a figure's justification is visible.
 *
 * The component cannot invent a reason: `CostComponent` pairs a `null` amount with
 * a non-null reason in the type, so the branch below has one to print.
 */
function CostRow({ component }: { readonly component: CostComponent }) {
  const missingAmount =
    component.amountUsd === null ? formatMissing(missing(component.missingReason)) : null;

  return (
    <div className="cost__row">
      <p className="cost__amount">
        <span className="cost__label">{component.label}</span>
        <span className="cost__value num">
          {component.amountUsd === null ? missingAmount : formatUsd(component.amountUsd)}
        </span>
      </p>
      <p className="cost__line">{component.detail}</p>
      {component.missingReason === null ? null : (
        <p className="cost__line cost__line--missing">{component.missingReason}</p>
      )}
    </div>
  );
}
