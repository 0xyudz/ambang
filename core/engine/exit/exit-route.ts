/**
 * Turning observed pools into an exit-dependency reading.
 *
 * ## What this computes, exactly
 *
 * For one token, the pools that pair it against a stablecoin are the token's
 * **stable exit routes**. The share is this pool's reserve over the sum of those
 * routes' reserves. That is arithmetic on published numbers and nothing else: no
 * price impact, no stress scenario, no modelled depth.
 *
 * ## Why the share is an upper bound, always
 *
 * The scan is bounded (see `ExitDependencyConfig`), and the endpoint sorts by
 * reserve descending, so every pool the scan did not reach is smaller than the
 * smallest pool it did. Missing pools can only grow the denominator, so the true
 * share is at most the computed one. `truncated` says whether that applies.
 *
 * The flag is not decoration. A share printed as exact would be a claim the fetch
 * cannot support, and it would be wrong in the direction that makes the venue look
 * riskier — which is a real cost, because it would push a reader away from a
 * perfectly liquid pool.
 *
 * ## Why routes are classified by mint and never by symbol
 *
 * A symbol is a string a token chooses for itself. Classifying by symbol would let
 * any token call itself `USDC` and be counted as a stable exit for the token next
 * to it. `ExitRoute.counterpartyMint` is the identity, and the config's stable list
 * is keyed by mint for the same reason.
 */
import type {
  ExitRoute,
  ExitUnavailable,
  RouteClass,
} from "../../types/exit-dependency.js";
import type { ExitDependencyConfig } from "../../types/config.js";

/**
 * One pool as the engine sees it, before classification.
 *
 * Deliberately free of the API's shape: the adapter maps to this, so a change in the
 * API's JSON never reaches the arithmetic. `reserveUsd` is a number here because the
 * caller has already decided what to do with an unparseable reserve (exclude it).
 */
export type RawExitRoute = {
  readonly poolAddress: string;
  readonly dex: string | null;
  readonly poolName: string;
  readonly reserveUsd: number;
  readonly baseMint: string;
  readonly quoteMint: string;
  readonly baseSymbol: string | null;
  readonly quoteSymbol: string | null;
};

/** What one route is, from the point of view of a token and a pool. */
export type ClassifiedRoute = {
  readonly route: ExitRoute;
  /** The pool the position is in. */
  readonly isThisPool: boolean;
};

/**
 * Classifies one route from the perspective of `tokenMint`.
 *
 * A pool that pairs the token against itself is not an exit and is its own class
 * rather than being folded into `volatile`: a wash pool is a different finding from
 * an exit through another risky asset.
 */
export function classifyRoute(
  raw: RawExitRoute,
  tokenMint: string,
  thisPool: string,
  stableMints: Readonly<Record<string, string>>,
): ClassifiedRoute {
  const tokenIsBase = raw.baseMint === tokenMint;
  const counterpartyMint = tokenIsBase ? raw.quoteMint : raw.baseMint;
  const counterpartySymbol = tokenIsBase ? raw.quoteSymbol : raw.baseSymbol;

  return {
    isThisPool: raw.poolAddress === thisPool,
    route: {
      poolAddress: raw.poolAddress,
      dex: raw.dex,
      poolName: raw.poolName,
      reserveUsd: raw.reserveUsd,
      counterpartyMint,
      counterpartySymbol,
      routeClass: routeClassOf(counterpartyMint, tokenMint, stableMints),
    },
  };
}

function routeClassOf(
  counterpartyMint: string,
  tokenMint: string,
  stableMints: Readonly<Record<string, string>>,
): RouteClass {
  if (counterpartyMint === tokenMint) return "same-token";
  return stableMints[counterpartyMint] === undefined ? "volatile" : "stable";
}

/**
 * The reason a share could not be stated, or `null` when it could.
 *
 * `sawThisPool` is the distinction the panel must not lose. A pool whose row was
 * scanned and whose counterparty is volatile is `this-pool-not-stable` — a measured
 * fact about the venue. A pool the bounded scan never reached is
 * `this-pool-not-scanned` — an absence of evidence. Reporting the second as the first
 * would turn a page-limit artefact into a finding about the pool.
 */
export function exitUnavailable(
  stableCount: number,
  thisPoolReserveUsd: number | null,
  routeCount: number,
  sawThisPool: boolean,
): ExitUnavailable | null {
  if (routeCount === 0) return "no-routes";
  if (stableCount === 0) return "no-stable-route";
  if (thisPoolReserveUsd === null) return sawThisPool ? "this-pool-not-stable" : "this-pool-not-scanned";
  return null;
}

/**
 * Herfindahl index over the stable routes' shares, or `null` for an empty set.
 *
 * Reported beside the share because the two answer different questions: the share
 * is "how much runs through your pool", the index is "how many real alternatives
 * exist". A pool holding 30% of a two-venue market is not the same position as one
 * holding 30% of a five-venue market, and only the index says so.
 *
 * The parameter is structural — anything carrying a reserve — so the index can be
 * computed over raw routes and over classified ones with the same function. It never
 * reads a route's class, so requiring a classified route would be a type that lies
 * about what the arithmetic needs.
 */
export function concentrationHhi(routes: readonly { readonly reserveUsd: number }[]): number | null {
  const total = routes.reduce((sum, route) => sum + route.reserveUsd, 0);
  if (!(total > 0)) return null;

  return routes.reduce((sum, route) => sum + (route.reserveUsd / total) ** 2, 0);
}

export type { ExitDependencyConfig };
