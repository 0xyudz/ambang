/**
 * The hash, read into a route and into the area that owns it.
 *
 * ## Why this is not a router
 *
 * The app has a fixed set of screens, no nested routes, no parameters beyond a query
 * string, and no history manipulation. A router dependency would add a second way to
 * reason about navigation and a `Router` wrapper in every test, in exchange for nothing
 * this product needs.
 *
 * ## Why this lives outside `App.tsx`
 *
 * A `.tsx` module that exports both a component and a function breaks React Fast
 * Refresh, and the route parser is worth a test — "an unknown hash lands on Discover"
 * is a claim about behaviour, not about markup. Keeping it in a `.ts` module means both
 * are true at once.
 *
 * ## Why the areas are separate from the routes
 *
 * The header shows four places — Discover, Planner, Intelligence, Research — and the
 * app has more screens than that. `areaOf` is the mapping between the two, written once
 * so the header cannot highlight one area while the body renders another, and so a new
 * screen inherits its area from a table rather than from a copy of an `if` chain.
 *
 * ## Why an unknown hash is not an error
 *
 * A stale bookmark, a typo, or a link from a version that had a screen this one does
 * not should all land somewhere useful. Discover is the only screen that can be shown
 * without knowing anything else, so it is the fallback.
 */

/** The four places the header offers. A screen belongs to exactly one, or to none. */
export type Area = "discover" | "planner" | "intelligence" | "research";

export type Route =
  | { readonly name: "discover" }
  | { readonly name: "pool"; readonly pool: string }
  | { readonly name: "planner" }
  | { readonly name: "size"; readonly pool: string | null }
  | { readonly name: "result"; readonly query: string }
  | { readonly name: "intelligence"; readonly query: string }
  | { readonly name: "stability"; readonly query: string }
  | { readonly name: "rolling"; readonly query: string }
  | { readonly name: "research" }
  | { readonly name: "research-passport"; readonly pool: string }
  | { readonly name: "research-historical"; readonly pool: string }
  | { readonly name: "research-cross-venue" }
  | { readonly name: "research-strategy-autopsy" }
  | { readonly name: "methodology" }
  | { readonly name: "judge-lab" };

export type RouteName = Route["name"];

/**
 * The screens whose whole state is the query they were opened with.
 *
 * Listed once, as data, so adding a screen with a link means adding a name here and a
 * branch in `App.tsx` — not editing a chain of comparisons a reader has to check one by
 * one.
 *
 * `intelligence` is here because it takes a pool and, when Planner or a result hands it one,
 * a whole position. A landing page that read neither could not say which pool it was about,
 * and the brief requires it to receive the pool the reader selected rather than fall back to
 * whichever one happened to be newest.
 */
const QUERY_ROUTES: ReadonlySet<string> = new Set([
  "result",
  "intelligence",
  "stability",
  "rolling",
]);

/** The screens whose whole state is their name. */
const PLAIN_ROUTES: ReadonlySet<string> = new Set([
  "discover",
  "planner",
  "research",
  "research-cross-venue",
  "research-strategy-autopsy",
  "methodology",
  "judge-lab",
]);

/**
 * Which area each screen belongs to, or `null` for a reference screen.
 *
 * Methodology and the judge lab are how a reader checks the work, not places to work,
 * so they carry no area and the header marks nothing when one is open. Marking a
 * neighbour would tell the reader they are somewhere they are not.
 */
const AREA_OF: Readonly<Record<RouteName, Area | null>> = {
  discover: "discover",
  pool: "discover",
  planner: "planner",
  size: "planner",
  result: "planner",
  intelligence: "intelligence",
  stability: "intelligence",
  rolling: "intelligence",
  research: "research",
  "research-passport": "research",
  "research-historical": "research",
  "research-cross-venue": "research",
  "research-strategy-autopsy": "research",
  methodology: null,
  "judge-lab": null,
};

export function areaOf(routeName: string): Area | null {
  if (!isRouteName(routeName)) return null;
  return AREA_OF[routeName];
}

export function parseRoute(hash: string): Route {
  const [path = "", query = ""] = hash.replace(/^#\/?/, "").split("?");
  const slash = path.indexOf("/");
  // Everything after the first slash, joined back together. Slicing at the first slash
  // rather than destructuring `split("/")` is what keeps a third segment visible to the
  // checks below: `"pool/abc/extra".split("/")` destructured to two names silently drops
  // `extra`, and a link asking for a screen that does not exist would then have parsed as
  // a pool page.
  const head = slash === -1 ? path : path.slice(0, slash);
  const rest = slash === -1 ? "" : path.slice(slash + 1);

  if (head === "pool") return poolRoute(rest);
  if (head === "research-passport") return researchPassportRoute(rest);
  if (head === "research-historical") return researchHistoricalRoute(rest);
  // A second path segment names nothing this app has. Falling back is better than
  // rendering a screen for a link that was asking for something else.
  if (rest !== "") return { name: "discover" };

  return namedRoute(head, query);
}

/**
 * A screen named by one path segment, or Discover.
 *
 * Split from `parseRoute` because the two questions are different — "does this hash have
 * a shape the parser understands" and "which screen is this name" — and each has enough
 * branches to be worth reading on its own.
 */
function namedRoute(head: string, query: string): Route {
  // `#/pools` was the old catalogue route. It stays addressable so a bookmark from an
  // earlier build lands on the screen that replaced it, not on a fallback.
  if (head === "" || head === "pools") return { name: "discover" };
  if (head === "size") return { name: "size", pool: new URLSearchParams(query).get("pool") };
  if (QUERY_ROUTES.has(head)) {
    return { name: head as "result" | "intelligence" | "stability" | "rolling", query };
  }
  if (PLAIN_ROUTES.has(head)) return { name: head as "discover" };

  return { name: "discover" };
}

/** A pool page, or Discover when the address segment is missing or unusable. */
function poolRoute(rest: string): Route {
  if (rest === "" || rest.includes("/")) return { name: "discover" };

  try {
    return { name: "pool", pool: decodeURIComponent(rest) };
  } catch {
    return { name: "discover" };
  }
}

/** A research passport page, or Research when the address segment is missing or unusable. */
function researchPassportRoute(rest: string): Route {
  if (rest === "" || rest.includes("/")) return { name: "research" };

  try {
    return { name: "research-passport", pool: decodeURIComponent(rest) };
  } catch {
    return { name: "research" };
  }
}

/** A historical market analysis page, or Research when the address segment is missing or unusable. */
function researchHistoricalRoute(rest: string): Route {
  if (rest === "" || rest.includes("/")) return { name: "research" };

  try {
    return { name: "research-historical", pool: decodeURIComponent(rest) };
  } catch {
    return { name: "research" };
  }
}

function isRouteName(value: string): value is RouteName {
  return Object.hasOwn(AREA_OF, value);
}
