/**
 * The page's closing panel: what this record supports, and what it does not.
 *
 * ## Why this replaces the card that repeated the pool's own figures
 *
 * The reference sheet ends with an "Observations & Recommendations" panel — two short findings
 * side by side, and a door to the detailed analysis. The previous card in this slot printed the
 * pool's name, venue, mechanism, TVL, volume, fee, history and age again: every one of those is
 * already on the page, most of them twice, because the KPI row above states four of them and the
 * fact cards state the rest. Repeating a figure is not a summary of it, and a reader who has
 * scrolled this far has read them.
 *
 * So the slot does what the sheet's slot does: it states the *verdict* the page has earned. Two
 * halves, because they are two different claims and conflating them is the mistake this product
 * exists to avoid:
 *
 *   - **What Ambang may do** — the capability classification, its reason, and (in Advanced) the
 *     rule id behind it. This is about Ambang, not about the pool.
 *   - **What the record is missing** — every reading on this page that the file did not supply,
 *     collected from the same builders the cards above use, so the two cannot disagree.
 *
 * ## Why the gaps are listed rather than counted
 *
 * "3 gaps" would be a score of the file's completeness, and there is no method behind such a
 * score: the facts are not weighted, and one missing hourly series is not comparable to one
 * missing creation date. The list names each one, so a reader can decide what matters to them.
 *
 * ## Why the second half is a `Unavailable`-shaped statement and not an empty list
 *
 * A record with nothing missing is a real and good state, and it must not render as an empty
 * panel — an empty panel reads as "the check did not run". It states that every reading the page
 * asks for was present.
 */
import { CapabilityStatus } from "../../components/CapabilityStatus.js";
import { Icon } from "../../components/Icon.js";
import { RuleLine } from "../../components/RuleLine.js";
import { capabilityDetail } from "../../state/capability.js";
import { absentFacts } from "./absent-facts.js";
import type { DiscoverRow } from "./discover-rows.js";
import type { PoolHistory } from "./usePoolHistory.js";

export function PoolObservations({
  row,
  pool,
  history,
  showRule,
}: {
  readonly row: DiscoverRow;
  readonly pool: string;
  readonly history: PoolHistory;
  /** `true` in Advanced view: the rule id is the technical detail behind the state. */
  readonly showRule: boolean;
}) {
  return (
    <section className="ui-card pool-obs" aria-labelledby="pool-obs-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="pool-obs-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="info" />
          </span>
          What this record supports
        </h2>
        <a className="pool-obs__door" href={`#/research-passport/${encodeURIComponent(pool)}`}>
          Full risk passport
        </a>
      </div>

      <div className="ui-split ui-split--even">
        <CapabilityNote row={row} showRule={showRule} />
        <GapsNote row={row} history={history} />
      </div>
    </section>
  );
}

/** The capability classification, in the design's left-hand observation slot. */
function CapabilityNote({
  row,
  showRule,
}: {
  readonly row: DiscoverRow;
  readonly showRule: boolean;
}) {
  return (
    <div className="pool-obs__item">
      <div className="pool-obs__head">
        <span className="pool-obs__icon" aria-hidden="true">
          <Icon name="shield" />
        </span>
        <h3 className="pool-obs__title">What Ambang can do</h3>
        <CapabilityStatus state={row.capability.state} />
      </div>
      <p className="pool-obs__body">{capabilityDetail(row.capability)}</p>
      {showRule ? <RuleLine capability={row.capability} className="pool-obs__rule" /> : null}
    </div>
  );
}

/**
 * Every reading the page asked for and the file did not supply.
 *
 * The reasons come from `absentFacts`, which reads the same three builders the fact cards above
 * render — so this panel cannot claim a figure is missing that a card above is printing, or the
 * reverse.
 */
function GapsNote({ row, history }: { readonly row: DiscoverRow; readonly history: PoolHistory }) {
  const gaps = absentFacts(row, history);

  return (
    <div className="pool-obs__item">
      <div className="pool-obs__head">
        <span className="pool-obs__icon" aria-hidden="true">
          <Icon name="alert" />
        </span>
        <h3 className="pool-obs__title">What the record is missing</h3>
        <span className="ui-tag">{`${String(gaps.length)} of the page's readings`}</span>
      </div>

      {gaps.length === 0 ? (
        <p className="pool-obs__body">
          Every reading this page asks for was present in the committed file: identity, the
          recorded metrics and the file&apos;s own extent. That is a statement about the record,
          not about the pool&apos;s safety or its future.
        </p>
      ) : (
        <ul className="pool-obs__gaps">
          {gaps.map((gap) => (
            <li key={gap.label} className="pool-obs__gap">
              <span className="pool-obs__gap-label">{gap.label}</span>
              <span className="pool-obs__gap-reason">{gap.absent ?? "Not reported."}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
