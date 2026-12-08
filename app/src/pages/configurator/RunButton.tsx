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
 * ## Why the button is withheld rather than disabled when the pool is refused
 *
 * A disabled button says "not yet": fill in a field, try again. An authorization
 * refusal is not like that — no keystroke changes it, because the decision rests on
 * committed evidence rather than on the form. So the refusal is a *sentence*, and there
 * is no element that looks like a door and does not open. The one exception is an
 * unfinished form, which is genuinely a "not yet" and keeps the disabled control with
 * the field's own message.
 *
 * ## Why every withheld state names the same reason the result screen would
 *
 * `refusal` is `refusalMessage(gate)` — the sentence `useRunSimulation` prints when a
 * link is followed and refused. A reader who meets the refusal here and follows a link
 * anyway would see the identical sentence, which is what makes the two screens one
 * decision rather than two opinions.
 */
export function RunButton({
  params,
  blocker,
  refusal,
  pool,
  date,
}: {
  readonly params: SimParams | null;
  /** Why the form cannot be submitted, or `null` when it can. */
  readonly blocker: string | null;
  /** Why the pool may not be simulated, or `null` when it may. */
  readonly refusal: string | null;
  readonly pool: string;
  readonly date: string;
}) {
  if (refusal !== null) return <Withheld reason={refusal} />;
  if (params === null) return <Incomplete blocker={blocker} />;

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

/**
 * The pool may not be run. No control is offered, because none would work.
 *
 * `role="alert"` because this is the one line on the screen a reader must not miss: the
 * form above it is a research exercise, and a reader who did not notice would read the
 * bounds as though a result were one click away.
 */
function Withheld({ reason }: { readonly reason: string }) {
  return (
    <div className="run run--withheld">
      <p className="run__withheld-label">Run withheld</p>
      <p className="run__refusal" role="alert">
        {reason}
      </p>
      <p className="run__reason">
        The bounds and observations above are computed from the committed snapshot and stand
        on their own. Nothing is simulated and no receipt is issued for this pool.
      </p>
    </div>
  );
}

/** The form is unfinished: a real "not yet", so the control stays with its reason. */
function Incomplete({ blocker }: { readonly blocker: string | null }) {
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
