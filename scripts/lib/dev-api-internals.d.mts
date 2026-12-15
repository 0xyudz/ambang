/**
 * Types for the pure half of the development API layer.
 *
 * `dev-api-internals.mjs` is `.mjs` because `vite.config.ts` imports it through Vite's own
 * config loader, which does not type-check its imports. TypeScript still needs the shape, so
 * the declaration lives beside it — the same arrangement as `dev-api.d.mts`.
 */

/** Everything the API layer owns. A request below this prefix is never a page. */
export const API_PREFIX: string;

/** The headers a handler's `Response` may not dictate to the dev socket. */
export const SKIP_HEADERS: Set<string>;

/** Whether a request is addressed to the API layer rather than to the page. */
export function isApiRequest(request: { url?: string }): boolean;

/**
 * `/api/market/pool` -> the module path relative to `api/`, or `null` if there is none.
 *
 * Pure. The URL parser has already normalised dot segments and backslashes, so the only
 * hostile shape left is a relative part beginning with a separator (from a doubled slash).
 */
export function routeRelativeOf(url: string): string | null;

/**
 * A module-relative route -> the absolute path of its `.ts` file, or `null` if it escapes
 * `api/`. Pure, so the containment rule is testable without the filesystem.
 */
export function routePathOf(root: string, relative: string): string | null;

/**
 * `/api/market/pool` -> the absolute path of `api/market/pool.ts`, or `null`.
 *
 * `null` covers a missing route and every traversal attempt.
 */
export function routeFileOf(root: string, url: string): string | null;

/** Copies the loaded environment into `process.env`, never overwriting a set variable. */
export function copyEnvironment(
  config: { mode: string; root: string; envDir?: string },
  loaded: Readonly<Record<string, string>>,
): void;

/** A message safe to show a developer: no headers, no environment, no stack. */
export function messageOf(error: unknown): string;
