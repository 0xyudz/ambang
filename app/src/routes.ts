/**
 * The hash, read into a route.
 *
 * ## Why this is not a router
 *
 * The app has seven screens, no nested routes, no parameters beyond a query string,
 * and no history manipulation. A router dependency would add a second way to reason
 * about navigation and a `Router` wrapper in every test, in exchange for nothing this
 * product needs.
 *
 * ## Why it lives outside `App.tsx`
 *
 * A `.tsx` module that exports both a component and a function breaks React Fast
 * Refresh, and the route parser is worth a test — "an unknown hash lands on the
 * picker" is a claim about behaviour, not about markup. Keeping it in a `.ts` module
 * means both are true at once.
 *
 * ## Why an unknown hash is not an error
 *
 * A stale bookmark, a typo, or a link from a version that had a screen this one does
 * not should all land somewhere useful. The picker is the only screen that can be
 * shown without knowing anything else, so it is the fallback.
 */

export type Route =
  | { readonly name: "pools" }
  | { readonly name: "size"; readonly pool: string | null }
  | { readonly name: "result"; readonly query: string }
  | { readonly name: "stability"; readonly query: string }
  | { readonly name: "rolling"; readonly query: string }
  | { readonly name: "methodology" }
  | { readonly name: "judge-lab" };

const ROUTE_NAMES = [
  "pools",
  "size",
  "result",
  "stability",
  "rolling",
  "methodology",
  "judge-lab",
] as const;

type RouteName = (typeof ROUTE_NAMES)[number];

/**
 * The screens whose whole state is the query they were opened with.
 *
 * Listed once, as data, so adding a screen with a link means adding a name here and
 * a branch in `App.tsx` — not editing a chain of comparisons that a reader has to
 * check one by one.
 */
const QUERY_ROUTES: ReadonlySet<RouteName> = new Set(["result", "stability", "rolling"]);

function isQueryRoute(name: RouteName): name is "result" | "stability" | "rolling" {
  return QUERY_ROUTES.has(name);
}

export function parseRoute(hash: string): Route {
  const [path = "", query = ""] = hash.replace(/^#\/?/, "").split("?");
  const name = path === "" ? "pools" : path;
  if (!isRouteName(name)) return { name: "pools" };
  if (name === "size") return { name, pool: new URLSearchParams(query).get("pool") };
  if (isQueryRoute(name)) return { name, query };
  return { name };
}

function isRouteName(value: string): value is RouteName {
  return (ROUTE_NAMES as readonly string[]).includes(value);
}
