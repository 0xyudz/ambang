/**
 * The four capability states as one chip, so no screen can word or colour them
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
 *
 * ## Why `authorization-unavailable` is dashed
 *
 * It is the one state that is a failure of *this deployment* rather than a finding about the
 * pool or its evidence. Dashed is the product's "this is not a measurement" treatment, which
 * is exactly right: no decision was obtained, so the chip must not look like one. It stays
 * distinct from `data-unavailable` by its wording, because "we could not ask" and "there is
 * nothing recorded" have different remedies — retry versus record.
 *
 * ## Why the chip words the *state* and not the finer status
 *
 * The five-capability status answers "which remedy does this finding need". The state answers
 * "does an execution door open". Those are different questions and the chip is asked the
 * second one: it sits at the top of a pool card, and the only action a card can offer is a
 * simulation.
 *
 * Worded by status, a live pool would read "Available with limitations" — because research on
 * it genuinely is available with limitations — on a card whose every other element is about
 * simulation. A reader would take that as "simulation is partly available", which is the
 * door-that-does-not-open this component exists to prevent. So the state word stays, and the
 * status is stated by the sentence beneath the chip (`capabilityDetail`), which names the
 * remedy without claiming a door.
 *
 * ## Why this is a `<span>` and not a `<p>`
 *
 * A status chip is a label, not a paragraph: it carries no prose of its own, and the
 * `title` hint is the only sentence it ever adds. Rendering it as a `<p>` made it a
 * block-level element that could be - and in `AuthorizationPanel` was - placed inside
 * another `<p>`, which is invalid HTML: the browser closes the outer paragraph early and
 * React 19 reports `<p> cannot be a descendant of <p>` as a console error on every render.
 * A `<span>` cannot reproduce that fault, because a span is phrasing content and every
 * element that can hold text can hold a span. The
 * chip's own layout is unchanged: `.ui-status` is `inline-flex`, so it lays out as a pill
 * either way, and the `Checking` state in `AuthorizationPanel` has always used a `<span>`
 * for exactly this reason.
 */
import { CAPABILITY_LABEL } from "../state/capability.js";
import type { CapabilityState } from "../state/capability.js";

const TONE: Readonly<Record<CapabilityState, string>> = {
  "simulation-available": "ui-status ui-status--grant",
  "research-only": "ui-status",
  "data-unavailable": "ui-status ui-status--absent",
  // Dashed, because it is not a measurement: no decision was obtained. Kept apart from
  // `data-unavailable` by its wording — "we could not ask" and "nothing is recorded" have
  // different remedies (retry versus record), and merging them would hide a retryable outage
  // behind an absent file.
  "authorization-unavailable": "ui-status ui-status--absent",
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
    <span className={TONE[state]} title={hint}>
      {CAPABILITY_LABEL[state]}
    </span>
  );
}
