/**
 * "Coverage Overview": the ring of recordings, and the key that says what each one means.
 *
 * ## Why the key is beside the ring rather than under it
 *
 * The design puts the ring on the left and its five legend rows on the right, and the two are one
 * object: the ring is the rows drawn. Here the rows are four recordings rather than four providers,
 * and each carries a state word and a sentence, so they need more width than a legend's value
 * column — but they still sit beside the ring, because stacking them would break the "here is the
 * picture, here are the same four facts" pairing the design is built on.
 *
 * ## Why each row keeps its note
 *
 * The design's legend rows are a label and a percentage. A recording's state is not a percentage —
 * "Not recorded" is a different fact from "0%" — so the row carries the state word and the
 * sentence that says what the state means, including the command that would create the file. That
 * sentence is the whole reason this screen exists, and a `title` would hide it from every reader on
 * a phone.
 */
import { Donut } from "../../../components/charts/Donut.js";
import { Icon } from "../../../components/Icon.js";
import type { KeyRow, OverviewReading } from "./coverage-overview.js";

export function OverviewCard({ reading }: { readonly reading: OverviewReading }) {
  return (
    <section className="ui-card cov-card" aria-labelledby="cov-overview-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="cov-overview-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="layers" />
          </span>
          Coverage Overview
        </h2>
        <span className="ui-tag">files, not scores</span>
      </div>

      <div className="cov-overview">
        <OverviewRing reading={reading} />
        <OverviewKey rows={reading.keyRows} />
      </div>

      <p className="ui-hint ui-hint--muted cov-overview__disclosure">{reading.disclosure}</p>
    </section>
  );
}

/** The ring, its centre, and the name a screen reader hears for the drawing. */
function OverviewRing({ reading }: { readonly reading: OverviewReading }) {
  return (
    <Donut
      showLegend={false}
      slices={reading.slices}
      summary={
        "The four recordings this pool can carry, divided into the ones that exist and the " +
        "ones that do not. The ring is a count of files, not a coverage score."
      }
      centre={
        <>
          <span className="donut__value">{reading.centreValue}</span>
          <span className="donut__label">{reading.centreLabel}</span>
        </>
      }
    />
  );
}

/**
 * The four recordings: a label and its state word, as the design's legend draws them.
 *
 * ## Why a present row carries no sentence and an absent one must
 *
 * The design's legend is a label and a percentage — one line per entry — and at four entries that
 * is what fits beside a 148px ring. A sentence under every row made the key 312px against the
 * ring's 148px, which set this card to 559px where the design's is 305px.
 *
 * A row that exists needs no explanation: its state word is the whole fact, and the paragraph
 * beneath the key says what "recorded" does and does not mean. A row that does *not* exist needs
 * the reason and the command that would create the file — that is the one thing on this card a
 * reader cannot infer, and it stays visible rather than moving into a `title`.
 */
function OverviewKey({ rows }: { readonly rows: readonly KeyRow[] }) {
  return (
    <ul className="cov-overview__key">
      {rows.map((row) => (
        <li
          key={row.key}
          className={row.present ? "cov-overview__row" : "cov-overview__row cov-overview__row--absent"}
        >
          <span className="cov-overview__mark" aria-hidden="true">
            <Icon name={row.present ? "check" : "alert"} />
          </span>
          <span className="cov-overview__body">
            <span className="cov-overview__label">
              {row.label}
              <span className="cov-overview__state">{row.state}</span>
            </span>
            {row.present ? null : <span className="cov-overview__note">{row.note}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
