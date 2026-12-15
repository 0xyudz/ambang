/**
 * "Data Sources": the requests the committed file records, as a table.
 *
 * ## Why the columns are the design's and the contents are not
 *
 * The design's table is a provider health board: four providers, a coverage percentage, a
 * "Healthy" pill and an age. This build has one provider for candles, one RPC for trades, no
 * health monitor and no age authority, so every one of those four columns would be invented.
 *
 * The table keeps the shape — source, status, when — and fills it from `snapshot.provenance`,
 * which is the file's own record of every request that contributed. A reader checking
 * reproducibility gets the endpoint and the status that `npm run verify` re-reads, and the exact
 * parameters in the disclosure beneath the table.
 *
 * ## Why the endpoint and the parameters are a disclosure and not columns
 *
 * At the content width this card is 394px. A four-column table gave the parameters 96px, where
 * `aggregate 1 · limit 1000 · currency usd · before 2026-12-04` wrapped to seven lines and made
 * each row 130px tall — so the card measured 756px and its two neighbours stretched to match, in a
 * band the design draws 290px tall.
 *
 * A second line inside the request cell fixed the row count but still cost two lines per row. The
 * endpoint and its parameters are the part of this table a reader consults *after* deciding the
 * request matters, so they belong in a disclosure: the rows keep the design's one-line density, and
 * the exact values are one click away rather than truncated, abbreviated or moved into a `title`.
 *
 * ## Why the status is a word and not a colour
 *
 * A green dot beside "HTTP 200" would be a health judgement. The status code is already the
 * measurement, and the card says underneath that a 2xx is a response rather than a verdict on the
 * provider.
 */
import { Icon } from "../../../components/Icon.js";
import { ScrollableTable } from "../../../components/ScrollableTable.js";
import type { SourceRow } from "./coverage-sources.js";

export function SourcesCard({ rows }: { readonly rows: readonly SourceRow[] }) {
  return (
    <section className="ui-card cov-card" aria-labelledby="cov-sources-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="cov-sources-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="building" />
          </span>
          Data Sources
        </h2>
        <span className="ui-tag">recorded requests</span>
      </div>

      {rows.length === 0 ? (
        <p className="ui-hint ui-hint--muted">
          This file records no request at all, so there is nothing to attribute. That is a defect
          in the file rather than a pool with no data source.
        </p>
      ) : (
        <SourcesBody rows={rows} />
      )}

      <p className="ui-hint ui-hint--muted">
        One provider answered every row. No health monitor exists here, so the status is the code
        the file captured.
      </p>
    </section>
  );
}

/** The table, and the disclosure holding the endpoints and their parameters. */
function SourcesBody({ rows }: { readonly rows: readonly SourceRow[] }) {
  return (
    <>
      <SourcesTable rows={rows} />
      <ParamsDisclosure rows={rows} />
    </>
  );
}

function SourcesTable({ rows }: { readonly rows: readonly SourceRow[] }) {
  return (
    <ScrollableTable label={`The ${String(rows.length)} API requests this snapshot records`}>
      <table className="ui-table cov-sources">
        <thead>
          <tr>
            <th scope="col">Request</th>
            <th scope="col">Status</th>
            <th scope="col">Fetched</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.key}
              className={row.ok ? "cov-sources__row" : "cov-sources__row cov-sources__row--failed"}
            >
              <th scope="row" className="cov-sources__label">
                {row.label}
              </th>
              <td className="cov-sources__status num">{row.status}</td>
              <td className="cov-sources__fetched num">
                <span className="cov-sources__date">{row.fetchedDate}</span>
                <span className="cov-sources__time">{row.fetchedTime}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollableTable>
  );
}

/**
 * The endpoint and exact parameters each request sent.
 *
 * Collapsed rather than dropped: `before_timestamp` is an epoch second that decides which slice of
 * history a file holds, and a reader re-running the request needs it. The summary says what is
 * inside and how many requests it covers, so the disclosure is not a mystery box.
 */
function ParamsDisclosure({ rows }: { readonly rows: readonly SourceRow[] }) {
  return (
    <details className="cov-sources__more">
      <summary className="cov-sources__summary">
        Endpoint and parameters for all {String(rows.length)} requests
      </summary>
      <dl className="cov-sources__list">
        {rows.map((row) => (
          <div key={row.key} className="cov-sources__item">
            <dt className="cov-sources__item-name">{row.label}</dt>
            <dd className="cov-sources__item-path num">{row.path}</dd>
            <dd className="cov-sources__item-params num">{row.params}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
