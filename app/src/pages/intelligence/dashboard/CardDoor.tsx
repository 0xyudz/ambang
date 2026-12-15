/**
 * The one door a dashboard card carries into the sub-screen that continues it.
 *
 * ## Why this is a component and not a paragraph per card
 *
 * Four cards on this dashboard link into the four Intelligence sub-screens: the concentration
 * ring into Market Concentration, the fee-quality absence into the fee audit, the activity grid
 * into Volume by Price, and the record card into Data Coverage & Confidence. Each of those links
 * needs the same three things — the position when the reader arrived with one, the pool when they
 * did not, and a button that sits at the card's bottom edge — and four copies of that is four
 * chances for one card to drop the position its neighbour kept.
 *
 * ## Why the door is not a bare "View details"
 *
 * A link whose text is "View details" tells a screen-reader user nothing about where it goes, and
 * a sighted reader nothing about what is behind it. Each door names the screen it opens, so the
 * link is meaningful read out of context — which is how a screen reader presents a list of links.
 *
 * ## Why the position travels
 *
 * A reader who came from a result has a configured width and size. A door that dropped them
 * would open the sub-screen on the product's defaults and silently measure a different position
 * from the one the reader configured. When there is no position the door still works: the
 * sub-screens fall back to `defaultPosition` and say so, and a made-up size here would make that
 * fallback unreachable and its disclosure false.
 */
import { subScreenDoorHref } from "../sub-screen-links.js";
import type { AnalysisPosition } from "../intelligence-steps.js";
import type { SubScreen } from "../sub-screen-links.js";

export type CardDoorProps = {
  /** Which sub-screen the door opens. */
  readonly screen: SubScreen;
  /** The link's own text, which names the destination rather than saying "View details". */
  readonly label: string;
  /** The pool the page is about, carried in the link. */
  readonly pool: string;
  /** The band the reader arrived with, or `null`. */
  readonly position: AnalysisPosition | null;
};

export function CardDoor({ screen, label, pool, position }: CardDoorProps) {
  return (
    <p className="intel-door">
      <a
        className="ui-button ui-button--secondary"
        href={subScreenDoorHref(screen, pool, position)}
      >
        {label}
      </a>
    </p>
  );
}
