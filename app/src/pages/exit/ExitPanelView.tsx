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
 * ## Why the line classes are local
 *
 * `.exit-panel__line` rather than `.assumption`, for the same reason the other panels
 * use theirs: `result-card-render.test.tsx` counts `.assumption` paragraphs to prove
 * seven figures produce seven claims, and panel lines under that class would make the
 * count uninterpretable.
 */
import type { ExitPanel } from "./exit-lines.js";

const LINE_CLASS: Readonly<Record<string, string>> = {
  finding: "exit-panel__line",
  unavailable: "exit-panel__line exit-panel__line--missing",
};

export function ExitPanelView({ panel }: { readonly panel: ExitPanel }) {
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

      {panel.rows.length > 0 ? <ExitTable panel={panel} /> : null}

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
    <table className="exit-panel__table">
      <caption className="exit-panel__caption">{panel.rowsCaption}</caption>
      <thead>
        <tr>
          <th scope="col">Pool</th>
          <th scope="col">Venue</th>
          <th scope="col" className="exit-panel__num">
            Reserve
          </th>
          <th scope="col" className="exit-panel__num">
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
            <td className="exit-panel__num">{row.reserve}</td>
            <td className="exit-panel__num">{row.share}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
