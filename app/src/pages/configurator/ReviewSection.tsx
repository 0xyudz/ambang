/**
 * The review half of the configure step: what the form means, and what it assumes.
 *
 * ## Why this is a separate module from the form
 *
 * The form is the question and the review is the answer to "so what would that mean". A
 * reader who has typed four numbers needs three things next — where each number came
 * from, what the committed candles say about the window it describes, and which
 * assumptions are the product's rather than theirs — and each is a section with its own
 * heading. Keeping them here means the form stays a form.
 *
 * ## Why the provenance section is not the same table twice
 *
 * The configured rows and the model assumptions are both `ProvenanceRow`s, so they render
 * through one component. They are separate sections because their subject differs: the
 * first is four numbers the reader can change, the second is three facts they cannot. A
 * single merged table would let a reader think the entry price was a field they had
 * missed.
 *
 * ## Why the observations sit between them
 *
 * Provenance answers "where did this number come from", observations answer "what did the
 * data say", assumptions answer "what did the model do with it". That is the order the
 * result card will present the same three things in, so a reader who reaches the card has
 * already met the shape.
 */
import { ObservationList } from "./ObservationList.js";
import { ProvenanceTable } from "./ProvenanceTable.js";
import type { ReviewData } from "./review-data.js";
import type { PanelDetail } from "../../components/panel-detail.js";
import type { SimulationParamsState } from "./useSimulationParams.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export function ReviewSection({
  form,
  snapshot,
  review,
  detail,
}: {
  readonly form: SimulationParamsState;
  readonly snapshot: Snapshot;
  readonly review: ReviewData;
  readonly detail: PanelDetail;
}) {
  return (
    <div className="configurator__review">
      <ProvenanceTable
        rows={review.provenance}
        caption="Where these numbers came from"
        detail={detail}
      />

      <section className="configurator__block" aria-labelledby="observations-heading">
        <h2 id="observations-heading" className="configurator__block-title">
          What the committed candles say
        </h2>
        <p className="ui-hint">
          Measured from the snapshot this run would read — not from a live feed. The window
          moves as you change the lookback, and the share inside the bounds as you change the
          width.
        </p>
        <ObservationList items={review.observations} />
      </section>

      <ProvenanceTable
        rows={review.assumptions}
        caption="What the model assumes, and you cannot change"
        detail={detail}
      />

      <DataProvenance snapshot={snapshot} params={form.params !== null} />
    </div>
  );
}

/**
 * The file the numbers came from, and the hash that identifies it.
 *
 * ## Why this is the last section
 *
 * It is the receipt of the *input*: a reader who wants to check the observations above
 * against the file needs the address and the digest, and neither is worth reading before
 * the numbers they identify. The canonical hash is the same value the receipt records, so
 * a judge can match this screen against a committed snapshot without trusting it.
 */
function DataProvenance({
  snapshot,
  params,
}: {
  readonly snapshot: Snapshot;
  /** Whether the form has produced parameters yet, which decides what the run would record. */
  readonly params: boolean;
}) {
  return (
    <section className="configurator__block" aria-labelledby="provenance-heading">
      <h2 id="provenance-heading" className="configurator__block-title">
        Data provenance
      </h2>
      <dl className="ui-data">
        <div className="ui-data__item">
          <dt className="ui-data__label">Snapshot hash</dt>
          <dd className="ui-data__value mono configurator__hash">{snapshot.canonicalHash}</dd>
        </div>
        <div className="ui-data__item">
          <dt className="ui-data__label">Fetched</dt>
          <dd className="ui-data__value num">{snapshot.fetchedAt}</dd>
        </div>
        <div className="ui-data__item">
          <dt className="ui-data__label">Recorded requests</dt>
          <dd className="ui-data__value num">{String(snapshot.provenance.length)}</dd>
        </div>
      </dl>
      <p className="ui-hint">
        {params
          ? "The run records this hash in its receipt, so the same file can be checked later."
          : "The run is not available until every field above is valid, so there is no receipt to record this hash in yet."}
      </p>
    </section>
  );
}
