/**
 * The eight panels, grouped by the question they qualify.
 *
 * ## Why the groups exist and why this is not a dashboard
 *
 * The brief forbids a grid of unrelated metrics. These eight do divide, and the division is an
 * argument rather than a taxonomy:
 *
 *   - **The venue** — exit dependency, wrapper basis. Both are about the pool a position lives
 *     in, and both cover something the price series cannot show, because the series is computed
 *     from that same pool's trades.
 *   - **The record** — trading hours, data coverage. What was measured about this pool's volume,
 *     and which files exist at all. Coverage is the list behind every other panel.
 *   - **The run** — resolution gap, venue comparison, fee audit, score audit. These compare two
 *     things this product computed beside one run, and every one of them needs an authorized run
 *     that this screen does not perform.
 *
 * A reader arriving to ask "can I trust this venue" and a reader asking "can I trust this number"
 * are asking different questions, and the groups say which panels answer which.
 *
 * ## Why the group is a discriminated union and not a boolean flag
 *
 * A group either holds recorded panels or simulated ones, never both, and the two families need
 * different props: the recorded ones take a snapshot, the simulated ones take a capability. As a
 * union, the renderer cannot hand a recorded panel a capability or a simulated panel a snapshot —
 * the compiler decides which branch applies, instead of a cast at the call site.
 */
import type { RecordedPanelId, SimulatedPanelId } from "./panel-guide.js";

type GroupBase = {
  readonly title: string;
  /** What the panels in this group have in common, in one line. */
  readonly lede: string;
};

export type PanelGroup =
  | (GroupBase & {
      readonly id: "venue" | "record";
      readonly kind: "recorded";
      readonly panels: readonly RecordedPanelId[];
    })
  | (GroupBase & {
      readonly id: "run";
      readonly kind: "simulated";
      readonly panels: readonly SimulatedPanelId[];
    });

export const PANEL_GROUPS: readonly PanelGroup[] = [
  {
    id: "venue",
    kind: "recorded",
    title: "The venue",
    lede:
      "Two things the price series cannot show, because the series is computed from this pool's " +
      "own trades: whether leaving depends on one venue, and whether the unit quoted is the " +
      "asset or one wrapper of it.",
    panels: ["exit", "basis"],
  },
  {
    id: "record",
    kind: "recorded",
    title: "The record",
    lede:
      "What was measured about this pool's volume, and which committed files exist at all. Data " +
      "coverage is the list behind every panel on this page, including the ones above.",
    panels: ["hours", "coverage"],
  },
  {
    id: "run",
    kind: "simulated",
    title: "The run",
    lede:
      "Four comparisons between two things one simulation produced: two resolutions, two venues, " +
      "two fee estimates, and the four components of one score. They render beside the run that " +
      "produces them, so this page states what each measures and where it lives rather than " +
      "computing the evidence a second time.",
    panels: ["resolution", "venues", "fee-audit", "score"],
  },
];
