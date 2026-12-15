/**
 * The refusal every engine screen prints, in one shape.
 *
 * ## Why this is a component and not three paragraphs
 *
 * `#/stability` and `#/rolling` each carried their own `<p className="state state--error"
 * role="alert">` with the sentence assembled inline, and Intelligence carried a third copy in
 * `.run-notice`. Three copies of one refusal is how a product ends up describing one decision
 * three ways — the failure this repository spends most of its comments avoiding — and the three
 * had already drifted: the Intelligence notice named the missing evidence and the other two did
 * not, while the other two said what the screen would have been and the Intelligence notice did
 * not. Each reader got a different half of the same explanation.
 *
 * So the shape is here, once, and it carries all three parts:
 *
 *   1. **the reason**, which is the classifier's own sentence plus its rule id. It is not
 *      reworded here: `refusalMessage` is the one wording, and the rule id inside it is what
 *      makes the claim traceable to the Phase 3.12 table.
 *   2. **the missing evidence**, from `evidenceGap`, which turns `R01` into the file a reader
 *      would have to commit. A rule id alone tells a reader that a check failed and not what to
 *      go and record.
 *   3. **the consequence**, which says what the screen would have been. This is the part that
 *      stops an empty screen reading as "the analysis found nothing": nothing was measured,
 *      because nothing was authorised to be.
 *
 * ## Why it takes a gate rather than a reason string
 *
 * A refusal is a `RunGate` that came back `ok: false`, and every caller already holds one — the
 * stability grid, the rolling distribution and the Planner's configure step all read it through
 * `useRunGate`. Taking the gate means the reason, the rule id and the missing evidence are all
 * derived from the same decision; a caller cannot print a reason beside a gap that belongs to a
 * different rule, because it never supplies either one.
 *
 * ## Why this is not used by the Intelligence panels
 *
 * `RunPanels` and the dashboard's section notice render the same `.run-notice` shape from a
 * `RunAccess`, which carries a capability rather than a gate — the Intelligence page never runs
 * the engine, so it never obtains one. Threading a gate through `panel-access.ts` to reach this
 * component would mean changing a verified surface to serve a refactor, so those two keep their
 * own renderer and this component documents the shape they share. The CSS moved to
 * `system.css` for exactly this reason: the class is now a shared component's, not
 * Intelligence's.
 *
 * ## Why the tone is a bar and not a frame
 *
 * A refusal is not a failure and grants no action, so it is not `--danger` and it is not lime.
 * `--warning` measures 1.46:1 on white, so a frame in it is a frame that is not there; the
 * neutral `--border-strong` is the boundary and the amber moves to the left bar, which is the
 * shape `.discover__warnings` and `.ui-alert-warning` already use. The reason is set in
 * `--warning-text` (12.44:1), never in the fill colour.
 */
import { WaysOut } from "./Blocked.js";
import { capabilityFromGate } from "../state/capability.js";
import { evidenceGap } from "../state/evidence-gap.js";
import { refusalMessage } from "../state/refusal-message.js";
import type { Way } from "./Blocked.js";
import type { RunGate } from "../../../core/types/authorization.js";

/** The refused half of a `RunGate`. An authorised gate has no refusal to print. */
export type RefusedGate = Extract<RunGate, { readonly ok: false }>;

export function RunRefusal({
  gate,
  consequence,
}: {
  readonly gate: RefusedGate;
  /**
   * What the screen would have shown, in this screen's own terms.
   *
   * `null` when the surface has nothing specific to add. The sentence belongs to the caller
   * because only the caller knows what it would have drawn — a grid, a distribution — and a
   * generic one written here would be true of every screen and useful on none.
   */
  readonly consequence: string | null;
}) {
  /*
   * The gap is rendered unconditionally, and there is deliberately no `null` branch.
   *
   * `evidenceGap` returns `null` only for a capability with `rule: null`, which is the
   * `data-unavailable` state — a pool with no snapshot at all. That state never arrives here: a
   * refused `RunGate` always carries a rule id, because `gateRun` cannot refuse without naming
   * the check that failed. A branch for a case the type cannot reach would suggest the case is
   * handled somewhere it is not, and this repository's rule is that a sentence about an
   * unreachable state is worse than no sentence. Rules the gap table does not describe get the
   * table's own fallback, which points at the reason above rather than inventing an explanation.
   */
  const gap = evidenceGap(capabilityFromGate(gate));

  return (
    <div className="run-notice run-notice--refused" role="alert">
      <p className="run-notice__reason">{refusalMessage(gate)}</p>
      <p className="run-notice__missing">{gap}</p>
      {consequence === null ? null : <p className="run-notice__consequence">{consequence}</p>}
    </div>
  );
}

/**
 * A refusal, and the doors out of it.
 *
 * ## Why the ways out are a wrapper and not a prop on `RunRefusal`
 *
 * The refusal block is also rendered by the Intelligence panels, which sit on a page that already
 * offers navigation and has no single next step to name — so a component that always emitted
 * buttons would force them to pass an empty list on every call. The wrapper is the composition
 * three engine screens actually want: a block, then one row of doors.
 *
 * ## Why it lives here and not in each caller
 *
 * `ResultRefusal` had this shape first and the two position-analysis screens then wanted it too.
 * Left to themselves they rendered the block alone — measured on the live page, `#/stability` and
 * `#/rolling` showed a refusal with no way forward at all while `#/result` showed the same refusal
 * with two buttons, so one deployment condition read as a dead end on two screens out of three.
 * The gap between them was two lines of JSX, which is exactly the kind of gap that reappears.
 *
 * ## Why the consequence stays the caller's
 *
 * Each screen knows what it would have drawn — a card, a grid, a distribution — and a generic
 * sentence here would be true of all three and useful on none. It is passed through untouched.
 */
export function RefusalWithWays({
  gate,
  consequence,
  ways,
}: {
  readonly gate: RefusedGate;
  readonly consequence: string;
  readonly ways: readonly Way[];
}) {
  return (
    <div className="run-refusal">
      <RunRefusal gate={gate} consequence={consequence} />
      <WaysOut ways={ways} />
    </div>
  );
}
