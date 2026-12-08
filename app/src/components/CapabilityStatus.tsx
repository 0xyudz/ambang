/**
 * The three capability states as one chip, so no screen can word or colour them
 * differently.
 *
 * ## Why this is a component and not a class a caller picks
 *
 * `PoolCard`, `FocusPoolBanner` and the pool detail header all state the same fact about
 * the same pool. If each one chose its own chip tone, a pool could be marked lime on
 * Discover and moss on its own page - and the reader would reasonably conclude the two
 * screens disagreed about whether Ambang can run it. The mapping from state to tone lives
 * here, once.
 *
 * ## Why only `simulation-available` is lime
 *
 * Lime is the product's "act on this" colour. A pool Ambang *can* simulate is the only
 * state that grants an action, so it is the only one that earns the tone. "Research
 * only" and "Data unavailable" are facts about Ambang's evidence; giving them a loud chip
 * would say the pool failed, which is the single confusion this product must not create.
 */
import { CAPABILITY_LABEL } from "../state/capability.js";
import type { CapabilityState } from "../state/capability.js";

const TONE: Readonly<Record<CapabilityState, string>> = {
  "simulation-available": "ui-status ui-status--grant",
  "research-only": "ui-status",
  "data-unavailable": "ui-status ui-status--absent",
};

export function CapabilityStatus({
  state,
  /** A fuller sentence for a `title`, when the chip's three words are not enough. */
  hint,
}: {
  readonly state: CapabilityState;
  readonly hint?: string;
}) {
  return (
    <p className={TONE[state]} title={hint}>
      {CAPABILITY_LABEL[state]}
    </p>
  );
}
