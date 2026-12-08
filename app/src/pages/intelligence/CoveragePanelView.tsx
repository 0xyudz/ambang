/**
 * The data-coverage panel: four rows saying which committed files exist.
 *
 * ## Why the finding is above the table
 *
 * "3 of 4 recordings exist" is the sentence; the rows are the evidence for it. A reader who
 * meets four rows first has to count them to reach the claim, and the count is the thing
 * that tells them whether the panels above are complete.
 *
 * ## Why an absent row stays in the table
 *
 * A missing recording that is silently dropped makes the set look complete. The row renders
 * muted with "Not recorded" and the command that would create the file, so the reader sees
 * the hole rather than an intact-looking list.
 *
 * ## Why the disclosure is not optional
 *
 * The panel counts files. A reader who read that count as a quality measure would conclude a
 * pool with four recordings is better than one with two, which is a claim about coverage
 * being a claim about the pool. The disclosure refuses that reading in the same place the
 * count appears.
 */
import { COVERAGE_HEADING } from "./coverage-lines.js";
import type { CoveragePanel } from "./coverage-lines.js";
import type { PanelDetail } from "../../components/panel-detail.js";

export function CoveragePanelView({
  panel,
  detail = "evidence",
}: {
  readonly panel: CoveragePanel;
  /** `verdict` renders the finding and the disclosure without the row table. */
  readonly detail?: PanelDetail;
}) {
  return (
    <section className="coverage" aria-labelledby="coverage-heading">
      <h2 className="coverage__heading" id="coverage-heading">
        {COVERAGE_HEADING}
      </h2>
      <p className="coverage__finding">{panel.finding}</p>

      {detail === "evidence" ? <CoverageTable panel={panel} /> : null}

      <p className="coverage__disclosure">{panel.disclosure}</p>
    </section>
  );
}

function CoverageTable({ panel }: { readonly panel: CoveragePanel }) {
  return (
    <table className="ui-table coverage__table">
      <caption className="coverage__caption">
        {panel.recordedCount} of {panel.totalCount} recordings exist for this pool
      </caption>
      <thead>
        <tr>
          <th scope="col">Recording</th>
          <th scope="col">State</th>
          <th scope="col">What it means</th>
        </tr>
      </thead>
      <tbody>
        {panel.rows.map((row) => (
          <tr key={row.key} className={row.present ? "coverage__row" : "coverage__row coverage__row--absent"}>
            <th scope="row" className="coverage__label">
              {row.label}
            </th>
            <td className="coverage__state">{row.value}</td>
            <td className="coverage__note">{row.note}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
