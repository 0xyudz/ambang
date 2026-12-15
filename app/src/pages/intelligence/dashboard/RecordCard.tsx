/**
 * The design's "Market Overview" slot, filled with what this deployment can say about the market
 * it reads: which files exist behind the page, and how deep they are.
 *
 * ## Why the design's four tabs are not here
 *
 * The design's card has Liquidity / Volume / Fees / Traders tabs, three figures and a small chart —
 * a market-wide summary across a population of pools. This page reads one pool, and its own figures
 * are already in the row at the top of the page. Repeating them here would be the page saying one
 * thing twice, and inventing a "Traders" count would be inventing a field the provider does not
 * publish. So the slot carries the one subject this page can summarise that the KPI row cannot: the
 * record itself.
 *
 * ## Why the count is stated as a count
 *
 * "3 of 4 recordings exist" is a fact about this deployment, not a score for the pool. A reader who
 * read it as a quality grade would conclude a pool with four files is a better pool, which nothing
 * here measured. The card says what the count is in the same place the count appears.
 *
 * ## Why the absent rows stay in the list
 *
 * A missing recording that is dropped makes the set look complete. Each row renders with its own
 * state word and its own sentence, and the absent ones name the command that would create the file.
 */
import { Icon } from "../../../components/Icon.js";
import { CardDoor } from "./CardDoor.js";
import type { AnalysisPosition } from "../intelligence-steps.js";
import type { CoveragePanel } from "../coverage-lines.js";

export function RecordCard({
  coverage,
  pool,
  position,
}: {
  readonly coverage: CoveragePanel;
  readonly pool: string;
  /** The band the reader arrived with, or `null`; see `subScreenDoorHref`. */
  readonly position: AnalysisPosition | null;
}) {
  return (
    <section className="ui-card intel-card" aria-labelledby="intel-record-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="intel-record-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="layers" />
          </span>
          What the record covers
        </h2>
        <span className="ui-tag">{`${String(coverage.recordedCount)} of ${String(coverage.totalCount)}`}</span>
      </div>

      <p className="intel-record__finding">{coverage.finding}</p>

      <RecordRows rows={coverage.rows} />

      <p className="ui-hint ui-hint--muted">{coverage.disclosure}</p>

      <CardDoor
        screen="intelligence-coverage"
        label="Data Coverage & Confidence"
        pool={pool}
        position={position}
      />
    </section>
  );
}

/** The four recordings, each with its own state word and its own sentence. */
function RecordRows({ rows }: { readonly rows: CoveragePanel["rows"] }) {
  return (
    <dl className="intel-record__list">
      {rows.map((row) => (
        <div
          key={row.key}
          className={
            row.present ? "intel-record__row" : "intel-record__row intel-record__row--absent"
          }
        >
          <dt className="intel-record__label">{row.label}</dt>
          <dd className="intel-record__value">{row.value}</dd>
          <dd className="intel-record__note">{row.note}</dd>
        </div>
      ))}
    </dl>
  );
}
