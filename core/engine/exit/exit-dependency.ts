/**
 * Assembling one token's exit-dependency reading.
 *
 * ## Why this is a separate module from `exit-route.ts`
 *
 * `exit-route.ts` answers "what is this one route?". This answers "what does the
 * whole set say?", which is a different question with its own failure modes: a token
 * with no stable route at all, a position sitting in a volatile pool, a reserve that
 * did not parse. Keeping them apart means each file stays under the size limit and,
 * more importantly, that the per-route rules are testable without constructing a
 * whole market.
 *
 * ## Why the sort is part of the answer
 *
 * `stableRoutes` is sorted by reserve descending, and that order is what the panel
 * renders. The order is produced here rather than in the component so the list and
 * the share cannot disagree about which pool is biggest.
 */
import {
  classifyRoute,
  concentrationHhi,
  exitUnavailable,
  type RawExitRoute,
} from "./exit-route.js";
import type { ExitDependency, ExitRoute } from "../../types/exit-dependency.js";
import type { ExitDependencyConfig } from "../../types/config.js";

export type ExitDependencyInput = {
  /** The token the position's volatile side is denominated in. */
  readonly tokenMint: string;
  readonly tokenSymbol: string | null;
  /** The pool the position is in. */
  readonly thisPool: string;
  readonly routes: readonly RawExitRoute[];
  readonly config: ExitDependencyConfig;
  /** `true` when the scan stopped at its page limit. */
  readonly truncated: boolean;
};

/**
 * The reading for one token.
 *
 * Every numeric field is either a measured sum or `null`. There is no path that
 * turns "we could not measure this" into a `0`, because a zero share would read as
 * "this pool holds none of the exit" — the exact opposite of the truth when the
 * fetch simply failed.
 */
export function computeExitDependency(input: ExitDependencyInput): ExitDependency {
  const classified = input.routes.map((route) =>
    classifyRoute(route, input.tokenMint, input.thisPool, input.config.stableMints),
  );

  const stableRoutes = byReserveDescending(
    classified.filter((entry) => entry.route.routeClass === "stable").map((entry) => entry.route),
  );
  const excludedRoutes = classified
    .filter((entry) => entry.route.routeClass !== "stable")
    .map((entry) => entry.route);

  const observedReserveUsd = stableRoutes.reduce((sum, route) => sum + route.reserveUsd, 0);
  const thisPoolReserveUsd = reserveOfThisPool(classified, stableRoutes);
  const sawThisPool = classified.some((entry) => entry.isThisPool);
  const unavailable = exitUnavailable(
    stableRoutes.length,
    thisPoolReserveUsd,
    classified.length,
    sawThisPool,
  );
  const hhi = concentrationHhi(stableRoutes);

  return {
    tokenMint: input.tokenMint,
    tokenSymbol: input.tokenSymbol,
    observedReserveUsd,
    thisPoolReserveUsd,
    sharePct: sharePct(thisPoolReserveUsd, observedReserveUsd, unavailable),
    concentrationHhi: hhi,
    effectiveVenues: hhi === null ? null : 1 / hhi,
    stableRoutes,
    excludedRoutes,
    routesObserved: classified.length,
    truncated: input.truncated,
    unavailable,
  };
}

/**
 * This pool's reserve, but only when it is a **stable** route.
 *
 * A position in a `TOKEN / SOL` pool is not on the token's stable exit path, so its
 * reserve must not be divided by the stable total — that would compare a pool
 * against a set it is not part of. `null` here becomes `this-pool-not-stable`, which
 * is a sentence the panel can print and a reader can act on.
 */
function reserveOfThisPool(
  classified: readonly { readonly route: ExitRoute; readonly isThisPool: boolean }[],
  stableRoutes: readonly ExitRoute[],
): number | null {
  const mine = classified.find((entry) => entry.isThisPool);
  if (mine === undefined || mine.route.routeClass !== "stable") return null;

  return stableRoutes.find((route) => route.poolAddress === mine.route.poolAddress)?.reserveUsd ?? null;
}

function sharePct(
  thisPoolReserveUsd: number | null,
  observedReserveUsd: number,
  unavailable: string | null,
): number | null {
  if (unavailable !== null || thisPoolReserveUsd === null) return null;
  if (!(observedReserveUsd > 0)) return null;

  return (thisPoolReserveUsd / observedReserveUsd) * 100;
}

function byReserveDescending(routes: readonly ExitRoute[]): readonly ExitRoute[] {
  return [...routes].sort((left, right) => right.reserveUsd - left.reserveUsd);
}
