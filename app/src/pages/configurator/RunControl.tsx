/**
 * The one control at the bottom of the form, chosen from the gate's own state.
 *
 * ## Why this is a component rather than branches in the form
 *
 * The gate has three states and each needs a different shape: `loading` (no control at all),
 * `ready` (the Run link, or a withheld run plus the reason, or a disabled control while the
 * form is unfinished), and `unavailable` (the Run link, because nothing has refused anything).
 * Written inline those branches put a second decision inside a render that is already long, and
 * the state that got it wrong was `loading`: `refusalOf` answered `null` while the gate was
 * unresolved and `RunButton` read `null` as "not refused", so a `Run simulation` link appeared
 * during the read and was replaced by `Run withheld` when it resolved. Measured on `#/size`,
 * that flash lasted about 60ms — long enough to be clicked, and exactly the door-onto-a-refusal
 * this product refuses to build.
 *
 * ## Why `unavailable` offers the control
 *
 * A refusal withholds the control because no edit and no retry would change the answer: the
 * decision is a fact about committed evidence. `unavailable` is the opposite — there is no
 * answer yet, because the service that decides could not be reached. Withholding here would
 * mean this screen inventing a refusal out of an outage, which is the defect this change
 * removes. So the control is offered and the server decides when the reader clicks.
 *
 * ## Why the refusal is announced by the panel and restated here
 *
 * `AuthorizationPanel` is the first region under the head and prints the refusal in
 * `role="alert"`. This control prints the same sentence again because a reader who scrolled to
 * the bottom of the form must not have to scroll back up to learn why there is no button — but
 * it does so without a second alert. Two identical alerts made a screen reader read the refusal
 * twice, and measured on `#/size` the page carried exactly two `role="alert"` nodes with
 * byte-identical text for one decision.
 */
import { RunButton } from "./RunButton.js";
import { refusalMessage } from "../../state/refusal-message.js";
import type { GateState } from "../../state/run-gate.js";
import type { SeriesWords } from "./sizing-subject.js";
import type { SimulationParamsState } from "./useSimulationParams.js";

export function RunControl({
  form,
  gate,
  pool,
  date,
  words,
}: {
  readonly form: SimulationParamsState;
  readonly gate: GateState;
  readonly pool: string;
  readonly date: string;
  /**
   * The vocabulary of the series, handed down so the withheld paragraph names what the bounds
   * above were computed from. A live reading has no snapshot to point at, and the default
   * sentence names one.
   */
  readonly words?: SeriesWords;
}) {
  if (gate.status === "loading") return <RunChecking />;

  return (
    <RunButton
      params={form.params}
      blocker={form.blocker}
      refusal={refusalOf(gate)}
      pool={pool}
      date={date}
      refusalAnnounced
      words={words}
    />
  );
}

/**
 * The refusal sentence, or `null` when this control must stay open.
 *
 * ## Why a `refused` gate is a refusal with no rule behind it
 *
 * `refusalMessage` turns a `RunGate` refusal into a sentence ending in `(rule R…)`, and that is
 * right for a classifier decision: a rule fired and the id makes it traceable. A live subject has
 * no classifier decision to report — no snapshot, no registry entry, nothing to classify — so the
 * gate carries a plain sentence instead, and it is printed as it stands. Building a `RunGate` to
 * reuse the formatter would have meant inventing a rule id for a check that cannot run.
 */
function refusalOf(gate: GateState): string | null {
  if (gate.status === "refused") return gate.reason;
  if (gate.status !== "ready") return null;
  if (gate.gate.ok) return null;

  return refusalMessage(gate.gate);
}

/**
 * The gate is still being read, so no action is offered.
 *
 * B-4 requires the Run control to be **absent**, not disabled, while the decision is being
 * read: a disabled button promises that something would enable it, and nothing the reader does
 * changes the server's answer. `role="status"` rather than `role="alert"` — this is an ordinary
 * "not yet", which G-7 keeps out of the alert vocabulary.
 */
function RunChecking() {
  return (
    <div className="run">
      <p className="run__reason" role="status">
        Asking the server whether this pool may be simulated… The Run control appears once that
        decision is known.
      </p>
    </div>
  );
}
