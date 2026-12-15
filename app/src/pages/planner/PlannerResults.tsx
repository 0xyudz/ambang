/**
 * The sheet's "Simulation Results" panel: what this build can put in that slot before a run.
 *
 * ## Why the design's figures are not printed
 *
 * The sheet's panel states Expected Yield 12.47%, Impermanent Loss −0.83%, Fee Income +1.32% and a
 * Net Return, with a sparkline under them and a "Key Insight" beside them. Every one of those is a
 * *result*: it needs the engine to run over the window. This page has run nothing — it has a
 * snapshot and a default configuration — so printing any of them would mean running the
 * simulation before the reader asked, and then presenting a forecast as a measurement.
 *
 * What the panel can hold is the honest version of the same slot: the statement that no run has
 * happened, and the door that leads to one. The door is the `result` step from the same
 * `plannerSteps` table, gated by the same `stepBlocker` rule, so the page cannot disagree with the
 * step table about whether it opens.
 *
 * ## Why the sizing step is filtered out
 *
 * This panel used to render both steps, and the sizing step is the same href as the select bar's
 * `Start planning` above it. On a page where every pool is refused, that left the reader looking at
 * a panel titled "Simulation results" whose only working control opened the position form — a
 * screen that simulates nothing. The panel keeps the step that runs the engine; the door to the
 * form is the bar's, once.
 *
 * ## Why the withheld door is text and not a disabled link
 *
 * The rule is `StepList`'s and this panel inherits it: a door onto a refusal is not offered at all,
 * and the reason is printed beside it. A disabled link would promise that something would enable
 * it, and nothing the reader does changes the server's decision.
 */
import { Icon } from "../../components/Icon.js";
import { stepBlocker } from "../context/StepList.js";
import type { Capability } from "../../state/capability.js";
import type { Step } from "../context/StepList.js";

export function PlannerResults({
  steps,
  capability,
}: {
  readonly steps: readonly Step[];
  readonly capability: Capability | null;
}) {
  return (
    <section className="ui-card planner-results" aria-labelledby="planner-results-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="planner-results-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="chart" />
          </span>
          Simulation results
        </h2>
        <span className="ui-unavailable__kind">No method yet</span>
      </div>

      <p className="planner-results__reason">
        Expected yield, impermanent loss, fee income and net return are all outputs of a run, and no
        run has happened: this page has read a snapshot and computed the range it would open with.
        Printing those four here would mean simulating before you asked, and presenting the answer
        as though it were a measurement.
      </p>

      <ul className="planner-doors">
        {steps
          .filter((step) => step.runsEngine)
          .map((step) => (
            <Door key={step.id} step={step} capability={capability} />
          ))}
      </ul>
    </section>
  );
}

function Door({ step, capability }: { readonly step: Step; readonly capability: Capability | null }) {
  const blocked = stepBlocker(step, capability);

  if (blocked !== null) {
    return (
      <li className="planner-doors__item" aria-disabled="true">
        <p className="planner-doors__label">{step.label}</p>
        <p className="planner-doors__reason">{blocked}</p>
      </li>
    );
  }

  return (
    <li className="planner-doors__item">
      <a className="planner-doors__link" href={step.href}>
        <span className="planner-doors__label">{step.label}</span>
        <span className="planner-doors__detail">{step.detail}</span>
      </a>
    </li>
  );
}
