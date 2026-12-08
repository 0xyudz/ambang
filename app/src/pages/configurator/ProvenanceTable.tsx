/**
 * The provenance table: every number on the configure step, and where it came from.
 *
 * ## Why this is a table and not a row of chips
 *
 * Four values, four sources, and one of them is usually an estimate standing in for a
 * measurement. A reader scanning the form needs to compare the sources, and a column of
 * them does that; four chips scattered under four fields do not. The `<th scope="row">`
 * also means a screen reader announces the label with each value.
 *
 * ## Why the kind is a word and not a colour
 *
 * Lime is reserved for the one state that grants an action. If "from your input" were
 * lime and "venue-typical estimate" were moss, the table would be making a judgement
 * about which number is better, which is not a claim Ambang can support. The kind is
 * printed in words and the table's own hairline does the separating.
 *
 * ## Why the note is the only thing the view control changes
 *
 * The kind is the honesty-critical half of the row: "venue-typical estimate" is what
 * stops a reader treating a table value as a measurement. So it renders in both views.
 * Advanced adds the sentence explaining *why*, which is detail rather than a caveat.
 */
import { KIND_LABEL } from "./param-provenance.js";
import type { ProvenanceRow } from "./param-provenance.js";
import type { PanelDetail } from "../../components/panel-detail.js";

export function ProvenanceTable({
  rows,
  caption,
  detail,
}: {
  readonly rows: readonly ProvenanceRow[];
  readonly caption: string;
  readonly detail: PanelDetail;
}) {
  return (
    <table className="ui-table provenance">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Parameter</th>
          <th scope="col">Value</th>
          <th scope="col">Source</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <th scope="row">{row.label}</th>
            <td className="ui-table__num">{row.value}</td>
            <td>
              <span className={`provenance__kind provenance__kind--${row.kind}`}>
                {KIND_LABEL[row.kind]}
              </span>
              {detail === "evidence" ? <span className="provenance__note">{row.note}</span> : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
