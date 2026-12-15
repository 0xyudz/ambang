/**
 * The four panels that compare engine output, on a screen that runs no engine.
 *
 * ## Why this section renders explanations instead of figures
 *
 * Resolution gap, venue comparison, fee audit and score audit each compare two things a *run*
 * produced. Intelligence has no run, and producing one here would duplicate the position
 * configuration workflow that belongs to Planner and would give the same evidence a second
 * interpretation — the two things this area is explicitly told not to do. So the honest content
 * of this section is what each panel measures, what it would not prove, and the exact reason
 * there is no number above it.
 *
 * ## Why the reason differs by state and is never blank
 *
 * Three states, three different sentences:
 *
 *   - `refused` — a classification refused the pool. The sentence is the classifier's own reason
 *     plus the evidence that would close the gap, so a reader can act on it.
 *   - `unavailable` — the authorization service did not answer. Nothing declined the pool, so the
 *     sentence says the question could not be put and that retrying is what would answer it.
 *   - `authorized` — the pool may be simulated, and the panel simply lives beside the run. This
 *     one points at the door instead of apologising for an absence.
 *
 * A single sentence for all three would either blame the pool for Ambang's missing evidence or
 * promise a number this screen will not produce.
 *
 * ## Why the guide renders in every state
 *
 * The five explanations are true regardless of whether a figure exists: they describe what the
 * panel measures and what it cannot prove. A reader who is deciding whether to go and run a
 * position needs them *before* the run, which is precisely when there is no figure.
 */
import { PanelGuideList, PanelQuestion } from "./PanelGuideList.js";
import { runAccess } from "./panel-access.js";
import type { PanelId, SimulatedPanelId } from "./panel-guide.js";
import type { Capability } from "../../state/capability.js";
import type { RunAccess } from "./panel-access.js";
import type { ViewMode } from "../../components/ViewToggle.js";

const RUN_PANELS: readonly SimulatedPanelId[] = ["resolution", "venues", "fee-audit", "score"];

export function RunPanels({
  capability,
  mode,
}: {
  readonly capability: Capability;
  readonly mode: ViewMode;
}) {
  const access = runAccess(capability);

  return (
    <>
      <RunNotice access={access} />
      {RUN_PANELS.map((id) => (
        <RunPanel key={id} id={id} access={access} mode={mode} />
      ))}
    </>
  );
}

/**
 * The reason no panel in this group has a figure, stated once above them.
 *
 * Printed once rather than repeated under each of the four panels: the reason is the same fact
 * about the same pool, and four copies would read as four separate problems.
 *
 * A refusal is announced with `role="alert"`, because it is a statement about why the reader
 * cannot do the thing they came for. The authorized sentence is ordinary page content and gets no
 * role: announcing it would interrupt a screen-reader user to tell them nothing is wrong. An
 * unavailable service gets no role either — nothing is wrong with the pool, and the retry
 * instruction is a remark rather than an alarm.
 */
function RunNotice({ access }: { readonly access: RunAccess }) {
  return (
    <div
      className={`run-notice run-notice--${access.state}`}
      role={access.state === "refused" ? "alert" : undefined}
    >
      <p className="run-notice__reason">{access.reason}</p>
      {access.state === "refused" && access.missing !== null ? (
        <p className="run-notice__missing">{access.missing}</p>
      ) : null}
    </div>
  );
}

function RunPanel({
  id,
  access,
  mode,
}: {
  readonly id: PanelId;
  readonly access: RunAccess;
  readonly mode: ViewMode;
}) {
  return (
    <div
      className={`panel-block panel-block--${id} panel-block--withheld`}
      id={`panel-${id}`}
      tabIndex={-1}
    >
      <PanelQuestion id={id} />
      <p className="panel-block__withheld">
        {access.state === "authorized"
          ? "No figure here: this panel is read beside the run it compares, on the result screen."
          : "No figure here, for the reason stated above."}
      </p>      <PanelGuideList id={id} mode={mode} />
    </div>
  );
}
