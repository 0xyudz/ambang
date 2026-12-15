/**
 * The exit-dependency panel: how much of a token's stable exit runs through this pool.
 *
 * ## Why the verdict is above the table
 *
 * The table is evidence for the sentence, and a reader who meets 8-12 rows of venues
 * first has to reconstruct the claim from them. The verdict says what the rows are for,
 * the table lets the reader check it, and the coverage line says what was excluded —
 * in that order, because each answers the question the previous one raises.
 *
 * ## Why the table marks the reader's own pool
 *
 * The rows are ordered by reserve, so the reader's venue can sit anywhere in the list.
 * Marking it — rather than reordering to put it first — keeps the ranking readable
 * while answering the only row-level question the reader has: where am I in this?
 *
 * ## Why this pool's row is not always present
 *
 * A position in a `TOKEN / SOL` pool is not on the token's stable exit path, so its
 * pool is not among the stable rows and the headline reports `this-pool-not-stable`
 * instead of a share. The panel does not manufacture a row to fill the gap.
 *
 * ## Why the lines are always shown and the table is not
 *
 * `detail` decides one thing only: whether the evidence table renders. The heading, the
 * lede, every finding line and the disclosure are the panel's *claim*, and a claim is
 * not "advanced" - a reader who never opens the table still has to be able to read what
 * was concluded and what it excluded.
 *
 * ## Why the line classes are local
 *
 * `.exit-panel__line` rather than `.assumption`, for the same reason the other panels
 * use theirs: `result-card-render.test.tsx` counts `.assumption` paragraphs to prove
 * seven figures produce seven claims, and panel lines under that class would make the
 * count uninterpretable.
 */
import type { ExitPanel } from "./exit-lines.js";
import type { PanelDetail } from "../../components/panel-detail.js";
import { ScrollableTable } from "../../components/ScrollableTable.js";

const LINE_CLASS: Readonly<Record<string, string>> = {
  finding: "exit-panel__line",
  unavailable: "exit-panel__line exit-panel__line--missing",
};

export function ExitPanelView({
  panel,
  detail = "evidence",
}: {
  readonly panel: ExitPanel;
  /** `verdict` renders the claim and its disclosure without the venue table. */
  readonly detail?: PanelDetail;
}) {
  return (
    <section className="exit-panel" aria-labelledby="exit-panel-heading">
      <h2 className="exit-panel__heading" id="exit-panel-heading">
        {panel.heading}
      </h2>
      <p className="exit-panel__lede">{panel.lede}</p>

      <div className="exit-panel__lines" aria-label="Exit dependency">
        {panel.lines.map((line) => (
          <p key={line.key} className={LINE_CLASS[line.kind] ?? "exit-panel__line"}>
            {line.text}
          </p>
        ))}
      </div>

      {panel.rows.length > 0 && detail === "evidence" ? <ExitTable panel={panel} /> : null}

      <p className="exit-panel__disclosure">{panel.disclosure}</p>
    </section>
  );
}

/**
 * The stable-exit venues.
 *
 * A real `<table>` rather than a grid of divs: the cells are comparable figures in
 * named columns, which is what a table means, and a screen reader can then announce a
 * row's reserve together with its venue instead of reading a flat list of numbers.
 */
function ExitTable({ panel }: { readonly panel: ExitPanel }) {
  return (
    <ScrollableTable label={`Stable exit by pool: ${panel.rowsCaption}`}>
      <table className="ui-table exit-panel__table">
        <caption className="exit-panel__caption">{panel.rowsCaption}</caption>
        <thead>
          <tr>
            <th scope="col">Pool</th>
            <th scope="col">Venue</th>
            <th scope="col" className="ui-table__num">
              Reserve
            </th>
            <th scope="col" className="ui-table__num">
              Share of stable exit
            </th>
          </tr>
        </thead>
        <tbody>
          {panel.rows.map((row) => (
            <tr
              key={row.key}
              className={row.isThisPool ? "exit-panel__row exit-panel__row--this" : "exit-panel__row"}
            >
              <th scope="row" className="exit-panel__pool">
                {row.name}
                {row.isThisPool ? <span className="exit-panel__tag">this pool</span> : null}
              </th>
              <td>{row.dex}</td>
              <td className="ui-table__num">{row.reserve}</td>
              <td className="ui-table__num">{row.share}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollableTable>
  );
}
