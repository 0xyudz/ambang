import { formatPctPoints } from "../../../../core/format/pct.js";
import { formatUsdWhole } from "../../../../core/format/usd.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/**
 * The primary action.
 *
 * The parameters travel in the URL rather than in memory, so the result page is a
 * link a user can copy, reload, or hand to someone else — and so the result the
 * verifier recomputes is exactly the one the receipt names. A result that only
 * exists in a React store cannot be verified by a judge who pastes a URL.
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
      <a className="run__button" href={resultHref(params, pool, date)}>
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

/**
 * `fee` is sent as a fraction, the same unit `SimParams` holds, so the result page
 * does not have to guess whether a `0.3` in the URL means 0.3% or 30%.
 */
function resultHref(params: SimParams, pool: string, date: string): string {
  const query = new URLSearchParams({
    pool,
    date,
    size: String(params.size),
    width: String(params.widthPct),
    lookback: String(params.lookbackDays),
    fee: String(params.feeTier),
    costs: params.includeCosts ? "1" : "0",
  });
  return `#/result?${query.toString()}`;
}
