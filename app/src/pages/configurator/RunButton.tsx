import { formatPctPoints } from "../../../../core/format/pct.js";
import { formatUsdWhole } from "../../../../core/format/usd.js";
import { resultHref } from "../result/result-params.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/**
 * The primary action.
 *
 * The parameters travel in the URL rather than in memory, so the result page is a
 * link a user can copy, reload, or hand to someone else — and so the result the
 * verifier recomputes is exactly the one the receipt names. A result that only
 * exists in a React store cannot be verified by a judge who pastes a URL.
 *
 * The query itself is built by `resultHref` in the result page's own module, next
 * to the reader. A writer here and a reader there is how a renamed key becomes a
 * result screen that reports a missing parameter, and the rename looks correct in
 * both files.
 *
 * When the form is invalid the button is disabled and states the reason. A greyed
 * control with no explanation is the most common way a form wastes a user's time.
 */
export function RunButton({
  params,
  blocker,
  pool,
  date,
}: {
  readonly params: SimParams | null;
  readonly blocker: string | null;
  readonly pool: string;
  readonly date: string;
}) {
  if (params === null) {
    return (
      <div className="run">
        <button type="button" className="run__button" disabled aria-describedby="run-reason">
          Run simulation
        </button>
        <p className="run__reason" id="run-reason">
          {blocker ?? "Fill in every field first."}
        </p>
      </div>
    );
  }

  return (
    <div className="run">
      <a className="run__button" href={resultHref({ pool, date, params })}>
        Run simulation
      </a>
      <p className="run__reason">
        {formatUsdWhole(params.size)} at ±{formatPctPoints(params.widthPct)},{" "}
        {params.lookbackDays} days
        {params.includeCosts ? ", costs included" : ", costs excluded"}.
      </p>
    </div>
  );
}
