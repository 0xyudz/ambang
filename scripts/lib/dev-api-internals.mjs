/**
 * The pure half of the development API layer: routing, environment, headers.
 *
 * ## Why this is separate from `dev-api.mjs`
 *
 * `dev-api.mjs` owns the Vite plugin object and the node socket. Everything worth a
 * regression test — resolving a URL to a handler file, refusing a traversal, copying
 * `.env` without clobbering a real variable — is a pure function of values. Splitting them
 * means the logic can be driven by `vitest` without starting a dev server, and the plugin
 * file stays small enough to read as what it is: a middleware registration.
 *
 * The two files are one feature. `dev-api.mjs` imports this one and adds only the socket.
 */
import { existsSync } from "node:fs";
import path from "node:path";

/** Everything the API layer owns. A request below this prefix is never a page. */
export const API_PREFIX = "/api/";

/** The only headers a handler's `Response` may not dictate to the dev socket. */
export const SKIP_HEADERS = new Set(["content-length", "content-encoding", "transfer-encoding"]);

/**
 * Whether a request is addressed to the API layer rather than to the page.
 *
 * A prefix sniff rather than a route list, so a new endpoint cannot silently regress to
 * being served as its own source file — which is exactly what happened before this layer
 * existed.
 */
export function isApiRequest(request) {
  return typeof request.url === "string" && request.url.startsWith(API_PREFIX);
}

/**
 * `/api/market/pool` -> the module path relative to `api/`, or `null` if there is none.
 *
 * ## What the URL parser already collapses, measured rather than assumed
 *
 * `new URL()` normalises dot segments **and treats a backslash as a separator for http
 * schemes**. So `/api/../x`, `/api/%2e%2e/x` and `/api/..\..\x` all arrive here already
 * collapsed to `/x`, and the slice below yields a mangled relative part rather than a
 * traversal. A `..` segment cannot reach `routePathOf` at all.
 *
 * That leaves exactly one hostile shape, and it is not `..`: a relative part that **begins with
 * a separator**, produced by a doubled slash (`/api//secret` -> `//secret`, `/api///secret` ->
 * `///secret`). `path.resolve(apiRoot, "/secret.ts")` treats that as absolute and discards
 * `apiRoot` entirely. This is the only input class the containment check below can reject, and
 * it is what the tests exercise — not the dot-segment forms, which the parser has already
 * defused.
 */
export function routeRelativeOf(url) {
  const pathname = new URL(url, "http://dev.local").pathname;
  const relative = pathname.slice(API_PREFIX.length).replace(/\/+$/, "");

  return relative === "" ? null : relative;
}

/**
 * A module-relative route -> the absolute path of its `.ts` file, or `null` if it escapes.
 *
 * Pure: no filesystem access, so the containment rule can be tested directly instead of only
 * through `existsSync`'s verdict. That distinction matters here — see `routeFileOf`.
 *
 * The two comparisons reject the same inputs (measured: disabling either alone leaves the other
 * firing), so they are deliberate redundancy on a security boundary rather than two different
 * rules. They are kept in independent formulations — a resolved-versus-joined equality and a
 * prefix comparison — so that a future edit to one cannot silently open the hole.
 */
export function routePathOf(root, relative) {
  const apiRoot = path.resolve(root, "api");
  const candidate = path.resolve(apiRoot, `${relative}.ts`);
  if (candidate !== path.join(apiRoot, `${relative}.ts`)) return null;
  if (!candidate.startsWith(`${apiRoot}${path.sep}`)) return null;

  return candidate;
}

/**
 * `/api/market/pool` -> the absolute path of `api/market/pool.ts`, or `null`.
 *
 * ## Why the containment check is tested through `routePathOf` and not through this function
 *
 * `existsSync` masks the guard in every reachable case: the one hostile shape that escapes
 * `api/` resolves to the drive root (`D:\secret.ts`), where no such module exists, so this
 * function returns `null` for a reason that has nothing to do with the guard. A mutation that
 * deletes both checks therefore survives a test written against *this* function — measured, and
 * the reason the resolution rule was split out. Without the check the plugin would be a
 * file-read primitive on the developer's machine for any file that did exist there.
 */
export function routeFileOf(root, url) {
  const relative = routeRelativeOf(url);
  if (relative === null) return null;

  const candidate = routePathOf(root, relative);

  return candidate !== null && existsSync(candidate) ? candidate : null;
}

/**
 * Copies `.env` into `process.env`, without overwriting anything already set.
 *
 * `api/` handlers read `process.env`, because that is what a Vercel function receives.
 * Vite loads `.env` into `import.meta.env` and **not** into `process.env`, so without this
 * step every development request would answer 503 "no CoinGecko API key" while a deployed
 * instance worked. The values are never logged, echoed, or placed in a response.
 *
 * ## Why an already-set variable wins
 *
 * A shell export must beat a developer's file, or the same code would behave differently
 * depending on which of the two a machine happened to have. The file is a default, not an
 * override.
 */
export function copyEnvironment(config, loaded) {
  for (const [name, value] of Object.entries(loaded)) {
    if (process.env[name] === undefined) process.env[name] = value;
  }
}

/** A message safe to show a developer: no headers, no environment, no stack. */
export function messageOf(error) {
  return error instanceof Error ? error.message : "unknown error";
}
