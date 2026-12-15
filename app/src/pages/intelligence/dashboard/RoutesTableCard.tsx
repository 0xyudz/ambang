/**
 * The design's "Top Pools by Volume" table, filled with the ranking this page can actually make.
 *
 * ## Why this is not the design's ranking
 *
 * The design ranks pools by 24h volume and prints TVL, a fee and a trend for each. None of those
 * columns can be filled honestly from one pool's files:
 *
 *   - **24h volume** is not a field on the pool resource — the snapshot holds one volume per
 *     recorded *day*, and the day before the newest one is a different day, not a 24-hour window;
 *   - **TVL** is the pool's reserve, which the API publishes as one number, not as a history;
 *   - **Trend** needs a previous reading this deployment does not store;
 *   - a *cross-pool* ranking needs a population, and this page reads one pool.
 *
 * What the exit scan does give is a ranking of real numbers: every pool that pairs this token
 * against a stablecoin, ordered by reserve, with each one's share of the observed total. That is a
 * venue table, so the card says so in its heading and in its caption — and the columns are the ones
 * the scan carries, not the design's.
 *
 * ## Why the reader's own pool is marked rather than moved
 *
 * The rows are ranked. Reordering to put this pool first would destroy the ranking that makes the
 * table readable, so the row is marked with weight and a `this pool` tag instead.
 *
 * ## Why a table and not the `Bars` list
 *
 * `Bars` is the shape for one figure per row read as a distribution. Here the reader compares four
 * fields across rows — venue, pair, reserve, share — and a table is the only surface that lets
 * those align into columns. The share is still the bar's number, formatted by the same builder.
 */
import { Icon } from "../../../components/Icon.js";
import { ScrollableTable } from "../../../components/ScrollableTable.js";
import { ROUTE_ROWS } from "./dashboard-panels.js";
import { panelSentence, shortAddress } from "./dashboard-text.js";
import type { ExitPanel, ExitRow } from "../../exit/exit-lines.js";

export function RoutesTableCard({ panel }: { readonly panel: ExitPanel }) {
  const rows = panel.rows.slice(0, ROUTE_ROWS);

  return (
    <section className="ui-card intel-card" aria-labelledby="intel-routes-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="intel-routes-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="layers" />
          </span>
          Stable-exit routes
        </h2>
        <span className="ui-tag">reserve share</span>
      </div>

      {rows.length === 0 ? (
        <p className="ui-hint ui-hint--muted">
          {panelSentence(panel.lines[0]?.text ?? "Nothing was recorded for this measurement.")}
        </p>
      ) : (
        <>
          <RoutesTable rows={rows} caption={panel.rowsCaption} />

          <p className="ui-hint ui-hint--muted">{remainder(rows.length, panel.rows.length)}</p>
        </>
      )}
    </section>
  );
}

/** The five rows, with the caption that says what they are. */
function RoutesTable({ rows, caption }: { readonly rows: readonly ExitRow[]; readonly caption: string }) {
  return (
    <>
      {/*
       * The caption is a paragraph above the scroll region, not a `<caption>` inside the table.
       * A caption is laid out at the *table's* width, which at 390px is wider than the region it
       * scrolls in — measured in the browser, the sentence was clipped mid-word at the region's
       * left edge. Outside the region it wraps at the card's width and stays whole.
       */}
      <p className="intel-routes__caption">{caption}</p>
      <ScrollableTable label={caption}>
        <table className="ui-table intel-routes">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Venue</th>
              <th scope="col">Pair</th>
              <th scope="col">Reserve</th>
              <th scope="col">Share</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <RouteRow key={row.key} row={row} rank={index + 1} />
            ))}
          </tbody>
        </table>
      </ScrollableTable>
    </>
  );
}

/**
 * What happened to the routes below the fifth.
 *
 * The count is stated rather than the rows being silently dropped: a five-row table that claims to
 * be the ranking would let a reader conclude the scan found five routes.
 */
function remainder(shown: number, total: number): string {
  if (shown >= total) return "Every route the scan counted is shown.";

  return (
    `The ${String(shown)} largest of ${String(total)} routes are shown; the other ` +
    `${String(total - shown)} are in the evidence table.`
  );
}

function RouteRow({ row, rank }: { readonly row: ExitRow; readonly rank: number }) {
  return (
    <tr className={row.isThisPool ? "intel-routes__row intel-routes__row--this" : "intel-routes__row"}>
      <td className="intel-routes__rank num">{String(rank)}</td>
      <th scope="row" className="intel-routes__venue">
        <span className="intel-routes__dex">{row.dex}</span>
        <span className="intel-routes__address num">{shortAddress(row.key)}</span>
        {row.isThisPool ? <span className="ui-tag">this pool</span> : null}
      </th>
      <td className="intel-routes__pair">{row.name}</td>
      <td className="intel-routes__reserve num">{row.reserve}</td>
      <td className="intel-routes__share num">{row.share}</td>
    </tr>
  );
}
