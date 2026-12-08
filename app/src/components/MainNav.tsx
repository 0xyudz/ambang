/**
 * The four-area nav, with the area that owns the current screen marked.
 *
 * ## Why four items and not one per screen
 *
 * The app has more screens than places. A row of nine links asks a reader to know what
 * `Stability` is before they can decide whether to click it; four areas ask only which
 * of four jobs they are doing. The screens inside an area are offered from that area's
 * own landing page, in the order they are meant to be used.
 *
 * ## Why the mark comes from the route name and not from the hash
 *
 * `parseRoute` is the same parser the screen switch uses, so the header cannot highlight
 * one area while the body renders another. Comparing raw hashes would fail for a bare
 * `#/size?pool=…` against `#/size`, and a nav that is right only on exact matches is a
 * nav that is wrong whenever a reader has configured anything.
 *
 * ## Why a screen maps to an area through a table
 *
 * `areaOf` in `routes.ts` owns the mapping. If each nav item carried a list of route
 * names instead, adding a screen would mean editing the nav, and the nav would slowly
 * become a second route table that could disagree with the first.
 *
 * ## Why `aria-current` and not only a class
 *
 * The accent wash is a visual cue. `aria-current` is the same claim in the accessibility
 * tree, and a screen reader announces it. Colour is the second cue. The value is `page`
 * when the area's own landing page is showing and `true` when a screen inside the area
 * is: those are different claims, and a reader who hears "current page" on a link that
 * leads elsewhere is being told something untrue.
 */
import { areaOf } from "../routes.js";
import type { Area } from "../routes.js";

const AREAS = [
  { area: "discover", href: "#/discover", label: "Discover" },
  { area: "planner", href: "#/planner", label: "Planner" },
  { area: "intelligence", href: "#/intelligence", label: "Intelligence" },
  { area: "research", href: "#/research", label: "Research" },
] as const;

export function MainNav({ currentRoute }: { readonly currentRoute: string }) {
  const current = areaOf(currentRoute);

  return (
    <nav className="main-nav" aria-label="Main navigation">
      {AREAS.map((item) => (
        <a
          key={item.href}
          href={item.href}
          className={
            item.area === current ? "main-nav__link main-nav__link--active" : "main-nav__link"
          }
          aria-current={currentMark(item.area, currentRoute, current)}
        >
          {item.label}
        </a>
      ))}
    </nav>
  );
}

/**
 * `undefined` rather than `"false"`: the attribute must be absent, not negated.
 *
 * A reference screen (methodology, the judge lab) maps to no area, so nothing is marked
 * and the reader is not told they are inside one of the four.
 */
function currentMark(
  area: Area,
  routeName: string,
  current: Area | null,
): "page" | "true" | undefined {
  if (area !== current) return undefined;
  return routeName === area ? "page" : "true";
}
