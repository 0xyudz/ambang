/**
 * The four inputs and the cost toggle, in the order a reader fills them in.
 *
 * ## Why this is its own module
 *
 * The configure step owns three things — the header, the authorization decision, and the
 * consequence of the form — and the form itself is the fourth. Keeping the field column
 * here means `ConfiguratorForm` reads as a sequence rather than as a list of nine
 * components, and the order the fields appear in is one file a reader can check against
 * `FIELD_ORDER`.
 *
 * ## Why the derived values are computed here rather than in the fields
 *
 * `widthContext` must describe the same window the bounds preview does, so it takes the
 * same `lookbackOf(form)` and the same `widthPctOf(form)`. Passing a raw string into one
 * and a parsed number into the other is how the width note and the bounds came to disagree
 * in an earlier build. The two readers in `form-window.ts` are the only place a raw field
 * becomes a number — this module calls each once and passes the result to both consumers.
 *
 * ## Why the column is split in two
 *
 * The first three fields describe the *position*: how much, how wide, over how long. The
 * last two describe what is *charged* for it. They read as one column and are one form,
 * but they answer different questions, and keeping them in one function made the column
 * long enough that neither question was visible at a glance.
 */
import { CostFields } from "./CostFields.js";
import { PositionFields } from "./PositionFields.js";
import { lookbackOf, widthPctOf } from "./form-window.js";
import type { SimulationParamsState } from "./useSimulationParams.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export function InputColumn({
  form,
  candles,
  tvlUsd,
}: {
  readonly form: SimulationParamsState;
  readonly candles: Snapshot["series"]["day"];
  /** The pool's reserve, or `null` when the API's string is not a usable number. */
  readonly tvlUsd: number | null;
}) {
  return (
    <div className="configurator__inputs">
      <PositionFields
        form={form}
        candles={candles}
        tvlUsd={tvlUsd}
        width={widthPctOf(form)}
        lookback={lookbackOf(form)}
      />
      <CostFields form={form} />
    </div>
  );
}
