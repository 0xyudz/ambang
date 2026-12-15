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
  /**
   * The four Intelligence sub-screens. Each takes the same locator the landing page does —
   * a pool, optionally with a whole position — because each is a single measurement *of one
   * pool*, and a screen that guessed which pool it was about would be describing a different
   * venue from the one the reader clicked.
   *
   * They are separate routes rather than sections of `#/intelligence` because the mockups
   * give each its own breadcrumb (`Home > Intelligence > Market Concentration`) and its own
   * control cluster. Folding them into one page would put four toolbars on one screen and
   * make a single link unable to open the panel it names.
   */
  | { readonly name: "intelligence-concentration"; readonly query: string }
  | { readonly name: "intelligence-fees"; readonly query: string }
  | { readonly name: "intelligence-volume"; readonly query: string }
  | { readonly name: "intelligence-coverage"; readonly query: string }
  | { readonly name: "stability"; readonly query: string }
  | { readonly name: "rolling"; readonly query: string }
  | { readonly name: "research" }
  /**
   * `pool` is `null` when the link named no usable address. That is a state the
   * screen renders deliberately ("this link names no pool") rather than a reason to
   * bounce the reader back to Research: a module card that sends the reader to the
   * page they were already on is the defect this parser used to hide.
   */
  | { readonly name: "research-passport"; readonly pool: string | null }
  | { readonly name: "research-historical"; readonly pool: string | null }
  /**
   * `pool` is the live pool the reader arrived from, when there is one. It becomes a side of
   * the comparison rather than the subject of the page: Cross-Venue compares a pool *with
   * others*, so a pool alone is not a comparison. The page therefore opens on the pair list with
   * this pool's pair added, instead of refusing the address for not being in the catalogue.
   */
  | { readonly name: "research-cross-venue"; readonly pool: string | null }
  /**
   * Carries the query of the Planner result it was opened from, when there is one.
   * An empty query means the module opened without a result and stays qualitative.
   */
  | { readonly name: "research-strategy-autopsy"; readonly query: string }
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
  "intelligence-concentration",
  "intelligence-fees",
  "intelligence-volume",
  "intelligence-coverage",
  "stability",
  "rolling",
  "research-strategy-autopsy",
]);

/** The screens whose whole state is their name. */
const PLAIN_ROUTES: ReadonlySet<string> = new Set([
  "discover",
  "planner",
  "research",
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
  "intelligence-concentration": "intelligence",
  "intelligence-fees": "intelligence",
  "intelligence-volume": "intelligence",
  "intelligence-coverage": "intelligence",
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

  const addressed = addressedRoute(head, rest);
  if (addressed !== null) return addressed;

  // A second path segment names nothing this app has. Falling back is better than
  // rendering a screen for a link that was asking for something else.
  if (rest !== "") return { name: "discover" };

  return namedRoute(head, query);
}

/**
 * A screen addressed by a path segment, or `null` for a screen named by its head alone.
 *
 * Split from `parseRoute` because these three share a shape the other screens do not: the
 * address *is* the path, and each has its own rule for what a missing or unusable one means.
 * The distinction matters — the Passport and Historical screens render a sentence for a link
 * that named no pool, while Discover is the fallback for a link that named no screen — so each
 * reader stays next to the module that owns it rather than in one chain.
 */
function addressedRoute(head: string, rest: string): Route | null {
  if (head === "pool") return poolRoute(rest);
  if (head === "research-passport") return researchPassportRoute(rest);
  if (head === "research-historical") return researchHistoricalRoute(rest);

  return null;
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
  // Cross-Venue takes its pool as a query parameter rather than a path segment, because the pool
  // is not the page's subject — the comparison is, and the pool is one side of it. A path segment
  // would read as "the comparison of this pool", which this module cannot produce.
  if (head === "research-cross-venue") return crossVenueRoute(query);
  if (QUERY_ROUTES.has(head)) {
    return {
      name: head as
        | "result"
        | "intelligence"
        | "intelligence-concentration"
        | "intelligence-fees"
        | "intelligence-volume"
        | "intelligence-coverage"
        | "stability"
        | "rolling"
        | "research-strategy-autopsy",
      query,
    };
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

/** A research passport page. A missing or unusable address is carried as `null`. */
function researchPassportRoute(rest: string): Route {
  const pool = poolSegment(rest);
  return { name: "research-passport", pool };
}

/** A historical market analysis page. A missing or unusable address is carried as `null`. */
function researchHistoricalRoute(rest: string): Route {
  const pool = poolSegment(rest);
  return { name: "research-historical", pool };
}

/**
 * A cross-venue comparison, with the live pool the reader arrived from.
 *
 * The address travels as `?pool=` rather than as a path segment, because it is not the page's
 * subject: the subject is a comparison, and the pool is one side of it. A path segment would read
 * as "the comparison of this pool", which is not a thing this module can produce — one pool is not
 * a comparison, and `verifyIdentity` says so.
 *
 * A link naming no pool is the ordinary entry from the Research landing page, and is `null` rather
 * than an error.
 */
function crossVenueRoute(query: string): Route {
  const pool = new URLSearchParams(query).get("pool")?.trim() ?? "";
  return { name: "research-cross-venue", pool: pool === "" ? null : pool };
}

/**
 * The address in a single path segment, or `null` when there is not exactly one.
 *
 * A third segment means the link was asking for something this app does not have, and
 * a malformed escape is a link a reader pasted badly. Both are "no usable address"
 * rather than "a different screen": the module's own page has a sentence for that and
 * the reader keeps the module they clicked on.
 */
function poolSegment(rest: string): string | null {
  if (rest === "" || rest.includes("/")) return null;

  try {
    const decoded = decodeURIComponent(rest);
    return decoded === "" ? null : decoded;
  } catch {
    return null;
  }
}

function isRouteName(value: string): value is RouteName {
  return Object.hasOwn(AREA_OF, value);
}
