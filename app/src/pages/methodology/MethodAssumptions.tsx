/**
 * Section 2: the assumption table.
 *
 * ## Why a table rather than a list
 *
 * Three columns force the two questions a caveat has to answer: *why* the assumption
 * exists and *what changes* if it is wrong. A prose list tends to answer only the
 * first, which makes it read as boilerplate.
 *
 * ## Why the rows are data
 *
 * `assumptions()` builds them from `config/config.json` (the TVL band factors, the
 * slippage cap) and from the measured gate facts, so the table cannot publish a band
 * factor the engine no longer uses. A test asserts the wording without rendering.
 */
import { APP_CONFIG } from "../../state/app-config.js";
import { assumptions } from "./assumptions-table.js";
import type { Assumption } from "./assumption-types.js";

export function MethodAssumptions() {
  const rows = assumptions({
    tvlBand: APP_CONFIG.tvlBand,
    slippageCap: APP_CONFIG.costs.slippageCap,
  });

  return (
    <section className="method" aria-labelledby="assumes-heading">
      <h2 id="assumes-heading">What Ambang assumes</h2>
      <p className="method__lede">
        Each assumption is a consequence of what the data source provides, not a
        convenience. The third column is what changes about the numbers if it is wrong.
      </p>
      <table className="method__table">
        <thead>
          <tr>
            <th scope="col">Assumption</th>
            <th scope="col">Why it exists</th>
            <th scope="col">If it is wrong</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <AssumptionRow key={row.id} row={row} />
          ))}
        </tbody>
      </table>
    </section>
  );
}

function AssumptionRow({ row }: { readonly row: Assumption }) {
  return (
    <tr>
      <th scope="row">{row.assumption}</th>
      <td>{row.why}</td>
      <td>{row.consequence}</td>
    </tr>
  );
}
