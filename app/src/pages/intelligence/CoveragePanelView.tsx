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
import type { CoveragePanel } from "./coverage-lines.js";
import type { PanelDetail } from "../../components/panel-detail.js";
import { ScrollableTable } from "../../components/ScrollableTable.js";

export function CoveragePanelView({
  panel,
  detail = "evidence",
  labelledBy,
}: {
  readonly panel: CoveragePanel;
  /** `verdict` renders the finding and the disclosure without the row table. */
  readonly detail?: PanelDetail;
  /**
   * The id of a heading the caller already renders, when it has one.
   *
   * ## Why this is a prop and not a second heading
   *
   * The panel's own `<h2>` is the question it answers, which is right on the Intelligence
   * dashboard where each panel is a sibling of the others and needs to name itself. On the
   * Data Coverage sub-screen the panel sits inside a card whose title already names the block,
   * so rendering both printed two headings one above the other — "Recordings for this pool"
   * followed by "What has actually been recorded about this pool?" — as if they were two
   * sections. The caller passes its title's id here, the panel drops its duplicate, and the
   * region keeps an accessible name either way.
   */
  readonly labelledBy?: string;
}) {
  return (
    <section className="coverage" aria-labelledby={labelledBy ?? "coverage-heading"}>
      {labelledBy === undefined ? (
        <h2 className="coverage__heading" id="coverage-heading">
          {panel.heading}
        </h2>
      ) : null}
      <p className="coverage__finding">{panel.finding}</p>

      {detail === "evidence" ? <CoverageTable panel={panel} /> : null}

      <p className="coverage__disclosure">{panel.disclosure}</p>
    </section>
  );
}

function CoverageTable({ panel }: { readonly panel: CoveragePanel }) {
  return (
    <>
      {/*
        The caption is a sibling of the scroll region, not a `<caption>` inside the table. A
        `<caption>` is laid out at the table's width, which at 390px is 462 units inside a 322-unit
        scroll region — so the one sentence that says what the rows are was clipped mid-word and
        slid out of view as soon as the reader swiped the columns. The table keeps its accessible
        name through `aria-label` below, which is not affected by the width.
      */}
      <p className="coverage__caption">{panel.caption}</p>
      <ScrollableTable
        label={`${panel.caption}: ${String(panel.recordedCount)} of ${String(panel.totalCount)} recorded`}
      >
        <table className="ui-table coverage__table" aria-label={panel.caption}>
          <thead>
            <tr>
              <th scope="col">Recording</th>
              <th scope="col">State</th>
              <th scope="col">What it means</th>
            </tr>
          </thead>
          <tbody>
            {panel.rows.map((row) => (
              <tr
                key={row.key}
                className={row.present ? "coverage__row" : "coverage__row coverage__row--absent"}
              >
                <th scope="row" className="coverage__label">
                  {row.label}
                </th>
                <td className="coverage__state">{row.value}</td>
                <td className="coverage__note">{row.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollableTable>
    </>
  );
}
