import { formatPctPoints } from "../../../../core/format/pct.js";
import { formatUsdWhole } from "../../../../core/format/usd.js";
import { resultHref } from "../result/result-params.js";
import { COMMITTED_WORDS } from "./sizing-subject.js";
import type { SeriesWords } from "./sizing-subject.js";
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
  refusalAnnounced = false,
  words = COMMITTED_WORDS,
}: {
  readonly params: SimParams | null;
  /** Why the form cannot be submitted, or `null` when it can. */
  readonly blocker: string | null;
  /** Why the pool may not be simulated, or `null` when it may. */
  readonly refusal: string | null;
  readonly pool: string;
  readonly date: string;
  /**
   * Whether another region on this screen has already announced this refusal.
   *
   * `AuthorizationPanel` sits above the form and prints the same sentence in `role="alert"`,
   * because it is the first thing under the head. Two alerts with identical text made a screen
   * reader read the refusal twice and gave a sighted reader two red blocks for one decision, so
   * the panel announces and this control restates. The default is `false` — a caller that
   * renders this component alone is the only voice on its screen and must alert.
   */
  readonly refusalAnnounced?: boolean;
  /**
   * The vocabulary of the series being sized.
   *
   * The withheld paragraph names what the bounds and observations were computed from. On the
   * committed path that is "the committed snapshot"; a live reading is not a snapshot, and saying
   * it was would describe a file that does not exist. The default keeps the committed sentence
   * byte-identical.
   */
  readonly words?: SeriesWords;
}) {
  if (refusal !== null) {
    return <Withheld reason={refusal} announced={refusalAnnounced} words={words} />;
  }
  if (params === null) return <Incomplete blocker={blocker} />;

  return (
    <div className="run">
      <a className="run__button" href={resultHref({ pool, date, params })}>
        Run simulation
      </a>
      <p className="run__reason">
        {formatUsdWhole(params.size)} at ±{formatPctPoints(params.widthPct)},{" "}
        {params.lookbackDays} {params.lookbackDays === 1 ? words.unit : words.units}
        {params.includeCosts ? ", costs included" : ", costs excluded"}.
      </p>
    </div>
  );
}

/**
 * The pool may not be run. No control is offered, because none would work.
 *
 * `aria-disabled="true"` on the container states the withheld state in the accessibility tree,
 * which is what §6.3 asks for on a withheld control: the container carries the state and the
 * reason is visible text inside it.
 *
 * The refusal is `role="alert"` only when this component is the screen's only announcement —
 * see `refusalAnnounced`.
 *
 * ## Why it says no edit here would change the answer
 *
 * The form above is fully editable and everything on it works, so the one wrong conclusion a
 * reader can reach is that some combination of size, width, lookback and fee would unlock the
 * run. Nothing would: the decision rests on committed evidence that this screen does not
 * write. Saying so is the difference between a withheld action and a puzzle.
 */
function Withheld({
  reason,
  announced,
  words,
}: {
  readonly reason: string;
  readonly announced: boolean;
  readonly words: SeriesWords;
}) {
  return (
    <div className="run run--withheld" aria-disabled="true">
      <p className="run__withheld-label">Run withheld</p>
      {announced ? (
        <p className="run__refusal">{reason}</p>
      ) : (
        <p className="run__refusal" role="alert">
          {reason}
        </p>
      )}
      <p className="run__reason">{withheldNote(words)}</p>
    </div>
  );
}

/**
 * The paragraph under a withheld control: why no edit would change the answer.
 *
 * ## Why the live branch says something different
 *
 * The committed sentence tells the reader the decision rests on the committed registry and that
 * the figures above come from the committed snapshot. Neither is true of a live reading: there is
 * no registry entry and no snapshot, which is exactly why the run is withheld. Saying the decision
 * "rests on the committed registry" there would name a document that does not exist and imply a
 * check ran. The live sentence names what is actually absent instead, and keeps the two claims the
 * reader needs: the figures above stand on their own, and nothing is simulated.
 */
function withheldNote(words: SeriesWords): string {
  if (words.source === "live") {
    return (
      "No value in the fields above changes this: a live CoinGecko reading has no committed " +
      "snapshot and no registry entry, so there is nothing for the classifier to read. The " +
      "bounds and observations are computed from the live series and stand on their own. A " +
      "receipted run is what is withheld; a live estimate is a separate path that mints nothing."
    );
  }

  return (
    "No value in the fields above changes this: the decision rests on the committed registry, " +
    "not on the form. The bounds and observations are computed from the committed snapshot and " +
    "stand on their own. Nothing is simulated and no receipt is issued for this pool."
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
