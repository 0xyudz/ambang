/**
 * A figure that could not be measured: the dash, with its reason on hover.
 *
 * The product rule is that a missing value renders as `—` with a reason and never
 * as `0`. `0` is a real measurement and a bad one; a dash says the value is
 * absent. The reason travels in `title` so it is one hover away rather than
 * hidden entirely, and `formatMissing` refuses anything that is not a genuine
 * `MissingValue`, so a real number cannot be routed through here by accident.
 */
import { formatMissing } from "../../../../core/format/usd.js";
import type { MissingValue } from "../../../../core/format/usd.js";

export function MissingFigure({ value }: { readonly value: MissingValue }) {
  return (
    <span className="figure__missing" title={value.reason}>
      {formatMissing(value)}
    </span>
  );
}
