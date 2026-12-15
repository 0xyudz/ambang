/**
 * The design's last band: the candle table, and the summary card beside it.
 *
 * ## Why the table is a card of its own and not inside the OHLCV panel
 *
 * The design puts "Historical Performance" at the bottom, beside a summary. That is where a table
 * belongs: it is the evidence, and evidence sits under the picture rather than in the middle of it.
 * The panel above the band is the *chart*, so a reader moving down the page gets shape then rows.
 *
 * ## Why the summary card carries the only primary control on the page
 *
 * The design's card has "Download Report" and "Compare Periods". Neither exists: this build has no
 * report export, and there is no second period to compare against. What the reader *can* do from a
 * window of observed candles is open the pool or configure a position in it, so the card's controls
 * are those two real doors — and the card says in the same breath why the design's two are absent.
 *
 * ## Why the candle table keeps the gap rows
 *
 * The rows come from `OhlcvTable`, which is the one component that knows how to print a missing
 * hour as a gap rather than as a zero. Re-rendering the candles here would be a second place for
 * that rule to drift, and the drift would show as a table contradicting the chart above it.
 */
import { Icon } from "../../components/Icon.js";
import { OhlcvTable } from "./OhlcvTable.js";
import { plannerHref, poolHref } from "../discover/card-links.js";
import { windowSentence } from "./hist-copy.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { CandleStats } from "./candle-observations.js";

export function EvidenceBand({
  candles,
  stats,
  pool,
  rangeName,
}: {
  readonly candles: readonly Candle[];
  readonly stats: CandleStats;
  readonly pool: string;
  readonly rangeName: string;
}) {
  return (
    <div className="hist-band hist-band--evidence ui-split ui-split--aside">
      <TableCard candles={candles} stats={stats} />
      <SummaryCard candles={candles} stats={stats} pool={pool} rangeName={rangeName} />
    </div>
  );
}

/** The candle rows, in the card shape the rest of the page uses. */
function TableCard({
  candles,
  stats,
}: {
  readonly candles: readonly Candle[];
  readonly stats: CandleStats;
}) {
  return (
    <section className="ui-card hist-table-card" aria-labelledby="hist-table-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="hist-table-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="calendar" />
          </span>
          Observed candles
        </h2>
        <span className="ui-tag">one row per hour</span>
      </div>

      <OhlcvTable candles={candles} stats={stats} />
    </section>
  );
}

/**
 * What the window says, and the two doors out of it.
 *
 * The paragraph is `windowSentence`, which is the same string the KPI row's notes and the findings
 * column are drawn from — so the summary cannot state a different total from the cards above it.
 */
function SummaryCard({
  candles,
  stats,
  pool,
  rangeName,
}: {
  readonly candles: readonly Candle[];
  readonly stats: CandleStats;
  readonly pool: string;
  readonly rangeName: string;
}) {
  return (
    <section className="ui-card hist-summary" aria-labelledby="hist-summary-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="hist-summary-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="layers" />
          </span>
          Window summary
        </h2>
      </div>

      <p className="hist-summary__body">{windowSentence(candles, stats, rangeName)}</p>

      <div className="hist-summary__actions">
        <a className="ui-button ui-button--primary" href={plannerHref(pool)}>
          Configure a position
        </a>
        <a className="ui-button ui-button--secondary" href={poolHref(pool)}>
          Open the pool
        </a>
      </div>

      <p className="ui-hint ui-hint--muted hist-summary__note">
        The design&rsquo;s &ldquo;Download report&rdquo; and &ldquo;Compare periods&rdquo; are not
        here: this build exports no report, and the response carried one window rather than two, so
        there is no second period to compare against.
      </p>
    </section>
  );
}
