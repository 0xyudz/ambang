/**
 * The left rail: four working areas, then the reference screens, then the promo.
 *
 * ## Why the nav moved from a top bar to a rail
 *
 * The mockups put navigation on the left and keep the top bar for identity and the
 * account control. That is not decoration: a left rail gives the four areas a permanent
 * position the eye can return to, and it frees the full content width for the dense
 * tables and two-column card rows the analytical screens need. A top nav that wraps at
 * 860px also pushed the page title below the fold on a phone; a rail collapses instead.
 *
 * ## Why `Settings` and `Help` are rendered disabled rather than omitted
 *
 * There is no settings screen and no help screen — `routes.ts` has no such route, and
 * inventing one would be a link to a 404. They are in the mockup, so they are drawn, but
 * as `aria-disabled` text with no `href`: a reader sees the shape of the product and
 * cannot click into nothing. The alternative — dropping them — makes the rail look like
 * a different, smaller product than the one the mockups describe.
 *
 * `aria-disabled` and not `disabled`: these are not buttons, so `disabled` does not
 * apply, and the value is what tells a screen reader the item exists but is not
 * available. `pointer-events` is left alone so the tooltip-free title text still shows.
 *
 * ## Why the promo card is not a link
 *
 * "Trade smarter. With proven data." is a marketing card with no destination in this
 * build. It carries no `href` and its call to action is a disabled control for the same
 * reason: a card that looks clickable and does nothing is worse than one that says so.
 *
 * ## Why the rail is a `<nav>` and the promo is not
 *
 * The rail's first group is navigation and is announced as one landmark. The promo and
 * the reference links are not navigation *to a place in the product* — the promo is
 * inert, and the reference links are in the footer already. Keeping them outside the
 * `<nav>` stops a screen reader offering the same four places twice.
 */
import { Icon } from "./Icon.js";
import { areaOf } from "../routes.js";
import type { Area } from "../routes.js";
import type { IconName } from "./Icon.js";

const AREAS = [
  { area: "discover", href: "#/discover", label: "Discover", icon: "search" },
  { area: "planner", href: "#/planner", label: "Planner", icon: "planner" },
  { area: "intelligence", href: "#/intelligence", label: "Intelligence", icon: "intelligence" },
  { area: "research", href: "#/research", label: "Research", icon: "research" },
] as const satisfies readonly {
  readonly area: Area;
  readonly href: string;
  readonly label: string;
  readonly icon: IconName;
}[];

/**
 * The screens that exist in the mockup but not in this build.
 *
 * Kept as data so the rail cannot accidentally grow a working link to a route that does
 * not exist: there is no `href` field here to fill in.
 */
const UNAVAILABLE = [
  { label: "Settings", icon: "settings" },
  { label: "Help", icon: "help" },
] as const satisfies readonly { readonly label: string; readonly icon: IconName }[];

export function SideNav({ currentRoute }: { readonly currentRoute: string }) {
  const current = areaOf(currentRoute);

  return (
    <aside className="side-rail">
      <nav className="side-nav" aria-label="Main navigation">
        {AREAS.map((item) => (
          <a
            key={item.href}
            href={item.href}
            className={
              item.area === current ? "side-nav__link side-nav__link--active" : "side-nav__link"
            }
            aria-current={currentMark(item.area, currentRoute, current)}
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </a>
        ))}
      </nav>

      <hr className="side-rail__rule" />

      <div className="side-nav side-nav--muted">
        {UNAVAILABLE.map((item) => (
          <span key={item.label} className="side-nav__link" aria-disabled="true">
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </span>
        ))}
      </div>

      <PromoCard />
    </aside>
  );
}

/**
 * The rail's closing card, drawn to match the mockup without claiming anything.
 *
 * It states the product's thesis rather than a result: "proven data" is what the receipt
 * and the verifier are for, and it is true of this build. The call to action is disabled
 * because it has nowhere to go — see the header note.
 */
function PromoCard() {
  return (
    <div className="promo-card">
      <span className="promo-card__mark" aria-hidden="true">
        <Icon name="research" />
      </span>
      <p className="promo-card__copy">
        Trade smarter.
        <br />
        With proven data.
      </p>
      <span className="promo-card__cta" aria-disabled="true">
        Learn more
      </span>
    </div>
  );
}

/**
 * `undefined` rather than `"false"`: the attribute must be absent, not negated.
 *
 * `page` for the area's own landing page and `location` for a screen inside it — the two
 * claims are different and the HTML standard defines both. A reference screen maps to no
 * area, so nothing is marked.
 */
function currentMark(
  area: Area,
  routeName: string,
  current: Area | null,
): "page" | "location" | undefined {
  if (area !== current) return undefined;
  return routeName === area ? "page" : "location";
}
