/**
 * The doors out of a section landing page, and the one rule that governs them.
 *
 * ## Why an unauthorised pool gets no door, not a disabled door
 *
 * Stability and rolling both call `useRunGate` and refuse an unauthorised pool. Offering
 * the link anyway and letting the reader find the refusal is the shape this product
 * spends most of its code avoiding: a control that looks like it works, then explains
 * that it does not. So a step whose screen runs the engine is rendered as text when the
 * pool's capability is not `simulation-available` — with the reason beside it, taken
 * from the same classification the target screen would use.
 *
 * ## Why sizing is exempt
 *
 * The configurator runs no engine and mints nothing. It is the screen a reader uses to
 * decide whether a position is worth asking about, and it works for every pool with a
 * committed snapshot, so it stays a door in every state.
 */
import type { Capability } from "../../state/capability.js";

export type Step = {
  readonly id: string;
  readonly href: string;
  readonly label: string;
  readonly detail: string;
  /** Whether the target screen runs the engine and therefore needs an authorization. */
  readonly runsEngine: boolean;
};

export function StepList({
  steps,
  capability,
}: {
  readonly steps: readonly Step[];
  /** `null` while the pool is still loading, so nothing is claimed either way. */
  readonly capability: Capability | null;
}) {
  return (
    <ul className="step-list">
      {steps.map((step) => (
        <li key={step.id} className="step-list__item">
          <StepItem step={step} capability={capability} />
        </li>
      ))}
    </ul>
  );
}

function StepItem({
  step,
  capability,
}: {
  readonly step: Step;
  readonly capability: Capability | null;
}) {
  const blocked = blockedReason(step, capability);

  if (blocked !== null) {
    return (
      <div className="step-list__blocked" aria-disabled="true">
        <p className="step-list__title">{step.label}</p>
        <p className="step-list__detail">{step.detail}</p>
        <p className="step-list__reason">{blocked}</p>
      </div>
    );
  }

  return (
    <a className="step-list__link" href={step.href}>
      <p className="step-list__title">{step.label}</p>
      <p className="step-list__detail">{step.detail}</p>
    </a>
  );
}

/**
 * Why this step cannot be offered, or `null` when it can.
 *
 * A step is blocked only when its own screen needs an authorization the pool does not
 * have. `capability === null` is "not yet known", which is not a refusal: the link is
 * withheld while loading rather than shown and then withdrawn.
 */
function blockedReason(step: Step, capability: Capability | null): string | null {
  if (!step.runsEngine) return null;
  if (capability === null) return "Checking whether this pool may be simulated…";
  if (capability.state === "simulation-available") return null;

  const rule = capability.rule === null ? "" : ` (rule ${capability.rule})`;
  return (
    `Not available for this pool: Ambang cannot simulate it${rule}. ` +
    "The screen would refuse, so this link is not offered."
  );
}
