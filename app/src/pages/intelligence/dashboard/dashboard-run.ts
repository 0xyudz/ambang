/**
 * The Simulation Evidence section: what the four run panels would compare, and why none of them
 * has a figure on this screen.
 *
 * ## Why this section has no charts
 *
 * Resolution gap, venue comparison, fee audit and score audit each compare two things a *run*
 * produced. Intelligence runs no engine — building one here would duplicate Planner's position
 * configuration and give the same evidence a second interpretation — so this section has no
 * inputs at all. A card drawn here would be a picture of numbers that do not exist, which is the
 * one outcome the brief forbids most explicitly. What the section *can* honestly show is the
 * availability of each panel and the reason it is empty.
 *
 * ## Why every card states the same reason and still renders separately
 *
 * The reason is one fact about one pool, so it is stated once in the section lede and repeated in
 * each card's availability slot only as the classifier's own sentence. Four cards that each
 * carried a *different* explanation would describe four problems where there is one. Four cards
 * that vanished would leave the section looking like a design decision rather than a refusal.
 *
 * ## Why the refusal is not softened when the pool is authorized
 *
 * An authorized pool may be simulated, but this screen still has no run. The honest content is
 * where the panel lives and the door to it, not a weaker copy of the result card. The card says
 * exactly that instead of apologising for an absence.
 *
 * ## Why an unavailable service gets no `role="alert"`
 *
 * The notice exists to announce a refusal, which is why the reader cannot do the thing they came
 * for. An unobtained decision is not that: nothing is wrong with the pool, and the reader's
 * action is to retry. Announcing it would interrupt a screen-reader user with an alarm about a
 * condition this screen cannot fix.
 */
import { runAccess } from "../panel-access.js";
import type { DashboardCard } from "./dashboard-types.js";
import type { Capability } from "../../../state/capability.js";
import type { RunAccess } from "../panel-access.js";

/** The four simulated panels, by id, with the question each one answers. */
const SIMULATED: readonly { readonly id: "resolution" | "venues" | "fee-audit" | "score"; readonly title: string; readonly interpretation: string }[] = [
  {
    id: "resolution",
    title: "Resolution gap",
    interpretation:
      "The same position run on the daily series and on the hourly one, so a reader can see how much of the result is an artefact of the daily close.",
  },
  {
    id: "venues",
    title: "Cross-venue comparison",
    interpretation:
      "The same parameters run against every other committed pool, so a reader can see whether this result is a property of the range or of this pool's history.",
  },
  {
    id: "fee-audit",
    title: "Fee validation",
    interpretation:
      "The modelled fee against the fee implied by the recorded trade tape, so the largest positive term in the net figure is checked rather than assumed.",
  },
  {
    id: "score",
    title: "Health score",
    interpretation:
      "The four weighted components of the position health score, so a reader can see which component moved the band rather than only where it landed.",
  },
];

/**
 * The refusal this section announces, or `null` when the pool may be simulated.
 *
 * ## Why this is a notice and not just the lede
 *
 * A refusal is G-7's first case for `role="alert"`: it is a statement about why the reader cannot
 * do the thing they came for, and it has to reach a screen reader without being hunted for. The
 * Basic view renders no `RunNotice` — that belongs to the Advanced view's run group — so without
 * this the refusal would be visible on the dashboard but never announced, which is a quieter
 * version of the same failure the alert exists to prevent.
 *
 * ## Why an authorized pool gets no notice
 *
 * `role="alert"` is rationed to a refusal, a withheld run and a failed load. "You may simulate this
 * pool, but this screen has no run" is none of those: announcing it would interrupt a screen-reader
 * user to tell them nothing is wrong.
 */
export type SimulationNotice =
  | { readonly state: "refused"; readonly reason: string; readonly missing: string | null }
  | null;

export function simulationEvidenceNotice(capability: Capability): SimulationNotice {
  const access = runAccess(capability);
  if (access.state !== "refused") return null;

  return { state: "refused", reason: access.reason, missing: access.missing };
}
export function simulationEvidenceCards(capability: Capability): readonly DashboardCard[] {
  const access = runAccess(capability);

  return SIMULATED.map((panel) => ({
    key: `run-${panel.id}`,
    title: panel.title,
    value: "\u2014",
    valueNote: "computed beside a run",
    interpretation: panel.interpretation,
    availability: availabilityOf(access),
    available: false,
    bars: [],
    detailId: panel.id,
  }));
}

/**
 * The reason there is no figure, in the panel's own cases.
 *
 * A refusal carries the classifier's sentence and the gap that would close it; an unavailable
 * service carries the failure and no gap, because nothing was found wanting; an authorized pool
 * carries the sentence that says where the panel lives. One sentence for all of them would
 * either blame the pool for Ambang's missing evidence or promise a number this screen will not
 * produce.
 */
function availabilityOf(access: RunAccess): string {
  if (access.state === "refused") {
    return access.missing === null ? access.reason : `${access.reason} ${access.missing}`;
  }

  return access.reason;
}

/** The section's lede, which states the one reason once above the four cards. */
export function simulationEvidenceLede(capability: Capability): string {
  const access = runAccess(capability);

  if (access.state === "authorized") {
    return "Four comparisons Ambang makes beside a run. This screen runs no simulation, so none of them has a figure here — each is read beside the run it compares, on the result screen.";
  }
  if (access.state === "unavailable") {
    return "Four comparisons Ambang makes beside a run. This screen runs no simulation, and whether this pool may be simulated could not be determined, so none of them has a figure here.";
  }

  return "Four comparisons Ambang makes beside a run. This screen runs no simulation, and this pool is not authorized to be simulated, so none of them has a figure here.";
}
