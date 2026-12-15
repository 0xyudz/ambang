/**
 * The wrapper-basis panel: whether this pool quotes the asset or one wrapper of it.
 *
 * ## Why the verdict is above the table
 *
 * The table is evidence for the sentence, and a reader who meets 10-14 rows of wrappers
 * first has to reconstruct the claim from them. The verdict says what the rows are for,
 * the table lets the reader check it, and the coverage line says which rows were excluded
 * and why — in that order, because each answers the question the previous one raises.
 *
 * ## Why the table marks the reader's own wrapper
 *
 * The rows are ordered by price, so the reader's wrapper can sit anywhere in the list.
 * Marking it — rather than reordering to put it first — keeps the ranking readable while
 * answering the only row-level question the reader has: where am I in this?
 *
 * ## Why an excluded row stays visible
 *
 * A wrapper that traded too little to be priced is still a wrapper of the same asset, and
 * hiding it would make the set look smaller and more agreeing than it is. It renders
 * muted with `—` in the spread column, so the reader can see what the floor removed.
 *
 * ## Why `detail` hides only the table
 *
 * The heading, the lede, the finding lines and the disclosure are the panel's claim and
 * its caveat. A reader in Basic view is choosing not to audit the prices, not choosing to
 * skip the sentence that says what the prices could not see - so only the rows collapse.
 *
 * ## Why the line classes are local
 *
 * `.basis-panel__line` rather than `.assumption`, for the same reason the other panels use
 * theirs: `result-card-render.test.tsx` counts `.assumption` paragraphs to prove seven
 * figures produce seven claims, and panel lines under that class would make the count
 * uninterpretable.
 */
import type { BasisPanel } from "./basis-lines.js";
import type { PanelDetail } from "../../components/panel-detail.js";
import { ScrollableTable } from "../../components/ScrollableTable.js";

const LINE_CLASS: Readonly<Record<string, string>> = {
  finding: "basis-panel__line",
  unavailable: "basis-panel__line basis-panel__line--missing",
};

export function BasisPanelView({
  panel,
  detail = "evidence",
}: {
  readonly panel: BasisPanel;
  /** `verdict` renders the claim and its disclosure without the wrapper table. */
  readonly detail?: PanelDetail;
}) {
  return (
    <section className="basis-panel" aria-labelledby="basis-panel-heading">
      <h2 className="basis-panel__heading" id="basis-panel-heading">
        {panel.heading}
      </h2>
      {panel.lede === null ? null : <p className="basis-panel__lede">{panel.lede}</p>}

      <div className="basis-panel__lines" aria-label="Wrapper basis">
        {panel.lines.map((line) => (
          <p key={line.key} className={LINE_CLASS[line.kind] ?? "basis-panel__line"}>
            {line.text}
          </p>
        ))}
      </div>

      {panel.rows.length > 0 && detail === "evidence" ? <BasisTable panel={panel} /> : null}

      {panel.disclosure === null ? null : (
        <p className="basis-panel__disclosure">{panel.disclosure}</p>
      )}
    </section>
  );
}

/**
 * The wrappers of this asset.
 *
 * A real `<table>` rather than a grid of divs: the cells are comparable figures in named
 * columns, which is what a table means, and a screen reader can then announce a wrapper's
 * price together with its issuer instead of reading a flat list of numbers.
 */
function BasisTable({ panel }: { readonly panel: BasisPanel }) {
  return (
    <ScrollableTable label={`Wrapper basis: ${panel.rowsCaption}`}>
      <table className="ui-table basis-panel__table">
        <caption className="basis-panel__caption">{panel.rowsCaption}</caption>
        <thead>
          <tr>
            <th scope="col">Wrapper</th>
            <th scope="col">Issuer</th>
            <th scope="col" className="ui-table__num">
              Price
            </th>
            <th scope="col" className="ui-table__num">
              vs cheapest
            </th>
            <th scope="col" className="ui-table__num">
              24h volume
            </th>
          </tr>
        </thead>
        <tbody>
          {panel.rows.map((row) => (
            <tr key={row.key} className={rowClass(row)}>
              <th scope="row" className="basis-panel__wrapper">
                {row.symbol}
                {row.isThisPool ? <span className="basis-panel__tag">this pool</span> : null}
                {row.counted ? null : <span className="basis-panel__tag basis-panel__tag--out">not counted</span>}
              </th>
              <td>{row.issuer}</td>
              <td className="ui-table__num">{row.price}</td>
              <td className="ui-table__num">{row.spread}</td>
              <td className="ui-table__num">{row.volume}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollableTable>
  );
}

/**
 * The row's modifier classes.
 *
 * A row can be both the reader's own and excluded, and the two facts must both survive:
 * the mark says "this is where you are", the muted style says "it did not count". Building
 * the string from both flags keeps either from hiding the other.
 */
function rowClass(row: BasisPanel["rows"][number]): string {
  const parts = ["basis-panel__row"];
  if (row.isThisPool) parts.push("basis-panel__row--this");
  if (!row.counted) parts.push("basis-panel__row--out");
  return parts.join(" ");
}
