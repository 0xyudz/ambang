/**
 * The two screens inside Intelligence, as data.
 *
 * ## Why these two and not the result page
 *
 * A result is one number from one window. Stability and rolling are the two ways this
 * product measures how much of that number was luck: across starting points and across
 * period lengths. Grouping them here is the thesis, not a taxonomy — a reader who has
 * read a result comes to Intelligence to find out how much of it to believe.
 *
 * ## Why both run the engine
 *
 * Both re-run the position many times over. Neither can say anything about a pool the
 * engine was not authorised to run, so both are gated and both are withheld on the
 * landing page when the pool is not `simulation-available`.
 *
 * ## Why the link carries a whole position and not just a pool
 *
 * This used to emit `#/stability?pool=…`, and that link was refused by its own
 * destination: the analysis screens read a position through `parsePositionQuery`, which
 * requires all seven keys and says so in a sentence about a malformed link. So a reader
 * who clicked the only door Intelligence offered met an error describing a mistake they
 * had not made. A door has to carry what its destination needs, and what the destination
 * needs is a position — the pool, the date, and the parameters the analysis will re-run.
 *
 * The parameters come from `positionParams`, which with no request calls `defaultPosition` — the
 * same builder the configurator uses — so the door opens on the position the product would have
 * offered anyway. The screen's own header prints the width it is measuring, so the reader is never
 * guessing which one they are looking at.
 *
 * ## Why the stability card no longer states a finding
 *
 * Its detail line used to end *"On the committed data two of six pools have no width that holds
 * across every period — which is the finding, not a failure to find one."* That is a hardcoded
 * result of a measurement this screen has not run, printed on a card whose whole purpose is to
 * offer the run. It is exactly the fabricated-data rule: a number about the committed snapshots
 * that no code computed, that would go stale the moment a snapshot was added, and that a reader
 * has no way to check from the page.
 *
 * What the card can honestly say is what the screen *does* — how many period lengths it re-runs,
 * which is `config.json`'s own `stability.windowDays` and is printed by the destination screen
 * too. Whether any width survives is what the reader clicks to find out, and the finding belongs
 * on the screen that measured it, where the sample size and the failures are beside it.
 */
import { APP_CONFIG } from "../../state/app-config.js";
import { positionHref } from "../position/position-link.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

export type IntelligenceStep = {
  readonly id: "stability" | "rolling";
  readonly href: string;
  readonly label: string;
  readonly detail: string;
  readonly runsEngine: boolean;
};

/** The position both analysis screens re-run. */
export type AnalysisPosition = {
  readonly pool: string;
  readonly date: string;
  readonly params: SimParams;
};

export function intelligenceSteps(
  position: AnalysisPosition | null,
): readonly IntelligenceStep[] {
  return [
    {
      id: "stability",
      href: hrefFor("stability", position),
      label: "Window stability",
      detail:
        `The same range re-run from every starting point the snapshot holds, at ` +
        `${String(APP_CONFIG.stability.windowDays.length)} period lengths. Whether any width ` +
        "survives all of them is the question the screen answers — with the sample size and the " +
        "failures beside it, rather than as a claim here.",
      runsEngine: true,
    },
    {
      id: "rolling",
      href: hrefFor("rolling", position),
      label: "Rolling entry",
      detail:
        "The same range entered on each date the window supports, counted by outcome, with " +
        "the fifth percentile — the answer to “and if it goes badly”.",
      runsEngine: true,
    },
  ];
}

/**
 * The bare route when there is no position to carry.
 *
 * `#/stability` with nothing after it is a legitimate entry: the analysis screens fall
 * back to the newest snapshot at the product's default position. So a page that cannot
 * build a position still links, and the destination resolves the same default the page
 * would have used.
 */
function hrefFor(route: "stability" | "rolling", position: AnalysisPosition | null): string {
  if (position === null) return `#/${route}`;
  return positionHref(route, position);
}
