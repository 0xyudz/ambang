/**
 * The review half of the configure step: what the form means, and what it assumes.
 *
 * ## Why this is a separate module from the form
 *
 * The form is the question and the review is the answer to "so what would that mean". A
 * reader who has typed four numbers needs three things next — where each number came
 * from, what the candles say about the window it describes, and which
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
 *
 * ## Why the data-provenance block has two shapes
 *
 * It is the receipt of the *input*, so it names what identifies the input. A committed snapshot is
 * identified by a hash anyone can recompute; a live CoinGecko reading has no hash, and printing an
 * empty one would read as the hash of nothing. The live branch therefore prints the origin and the
 * instant instead, and states that no receipt can record it.
 */
import { ObservationList } from "./ObservationList.js";
import { ProvenanceTable } from "./ProvenanceTable.js";
import { ORIGIN_DETAIL, ORIGIN_LABEL } from "../../../../core/market/origin.js";
import type { ReviewData } from "./review-data.js";
import type { PanelDetail } from "../../components/panel-detail.js";
import type { SimulationParamsState } from "./useSimulationParams.js";
import type { SizingOrigin, SizingSubject } from "./sizing-subject.js";

export function ReviewSection({
  form,
  subject,
  review,
  detail,
}: {
  readonly form: SimulationParamsState;
  readonly subject: SizingSubject;
  readonly review: ReviewData;
  readonly detail: PanelDetail;
}) {
  return (
    <div className="configurator__review">
      <ProvenanceTable
        rows={review.provenance}
        caption="Where these numbers came from"
        detail={detail}
        words={subject.words}
      />

      <section className="configurator__block" aria-labelledby="observations-heading">
        <h2 id="observations-heading" className="configurator__block-title">
          {subject.words.sayHeading}
        </h2>
        <p className="ui-hint">{subject.words.sayHint}</p>
        <ObservationList items={review.observations} />
      </section>

      <ProvenanceTable
        rows={review.assumptions}
        caption="What the model assumes, and you cannot change"
        detail={detail}
      />

      <DataProvenance origin={subject.origin} params={form.params !== null} />
    </div>
  );
}

/**
 * The source the numbers came from, and what identifies it.
 *
 * ## Why this is the last section
 *
 * It is the receipt of the *input*: a reader who wants to check the observations above against the
 * source needs its identity, and that is not worth reading before the numbers it identifies. The
 * canonical hash is the same value the receipt records, so a judge can match this screen against a
 * committed snapshot without trusting it.
 */
function DataProvenance({
  origin,
  params,
}: {
  readonly origin: SizingOrigin;
  /** Whether the form has produced parameters yet, which decides what the run would record. */
  readonly params: boolean;
}) {
  if (origin.kind === "live") return <LiveProvenance origin={origin} />;

  return (
    <section className="configurator__block" aria-labelledby="provenance-heading">
      <h2 id="provenance-heading" className="configurator__block-title">
        Data provenance
      </h2>
      <dl className="ui-data">
        <div className="ui-data__item">
          <dt className="ui-data__label">Snapshot hash</dt>
          <dd className="ui-data__value mono configurator__hash">{origin.canonicalHash}</dd>
        </div>
        <div className="ui-data__item">
          <dt className="ui-data__label">Fetched</dt>
          <dd className="ui-data__value num">{origin.fetchedAt}</dd>
        </div>
        <div className="ui-data__item">
          <dt className="ui-data__label">Recorded requests</dt>
          <dd className="ui-data__value num">{String(origin.requests)}</dd>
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

/**
 * The live source, which has no hash to print.
 *
 * Three rows that are all facts about the response rather than about a file: where it came from,
 * when this browser read it, and how many requests it took. The closing sentence says the one thing
 * that follows from the absence of a hash — no receipt can name these bytes — so a reader does not
 * go looking for a receipt that cannot exist.
 */
function LiveProvenance({
  origin,
}: {
  readonly origin: Extract<SizingOrigin, { readonly kind: "live" }>;
}) {
  return (
    <section className="configurator__block" aria-labelledby="provenance-heading">
      <h2 id="provenance-heading" className="configurator__block-title">
        Data provenance
      </h2>
      <dl className="ui-data">
        <div className="ui-data__item">
          <dt className="ui-data__label">Source</dt>
          <dd className="ui-data__value">{ORIGIN_LABEL[origin.dataOrigin]}</dd>
        </div>
        <div className="ui-data__item">
          <dt className="ui-data__label">Retrieved</dt>
          <dd className="ui-data__value num">{origin.retrievedAt ?? "not recorded"}</dd>
        </div>
        <div className="ui-data__item">
          <dt className="ui-data__label">Requests</dt>
          <dd className="ui-data__value num">{String(origin.requests)}</dd>
        </div>
      </dl>
      <p className="ui-hint">
        {`${ORIGIN_DETAIL[origin.dataOrigin]} There is no committed file, so there is no hash to ` +
          "print and no receipt can record these bytes."}
      </p>
    </section>
  );
}
