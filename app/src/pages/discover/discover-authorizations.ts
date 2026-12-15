/**
 * One shared authorization decision per pool, for the whole Discover page.
 *
 * ## The defect this module closes
 *
 * `discover-rows.ts` used to call `capabilityOf` over the raw committed `registry.json`. That
 * file never carries the deployment's freshness policy — an operator supplies it through the
 * environment, and the server merges it before classifying — so the browser's answer was R36 for
 * every pool. A correctly configured deployment therefore rendered "Research only / R36" on every
 * card and withheld `Analyze in Planner`, while the server would have granted the run.
 *
 * ## Why the decision is fetched here and not per card
 *
 * A card is a render function; it cannot await, and a `useEffect` inside one would issue six
 * requests per render of a six-pool catalogue. So the page asks once per visible pool, joins
 * concurrent requests through the shared cache, and passes the answers down as values. Two
 * consequences matter:
 *
 *   - **No per-card request.** `createJsonCache` coalesces identical keys, so a re-render or a
 *     second component asking for the same pool joins the in-flight promise instead of starting a
 *     second round trip.
 *   - **No card can form its own opinion.** The cache holds an `AuthorizationOutcome`, which
 *     carries either the server's `RunGate` or a failure. A card receives one of those; it never
 *     receives a registry to classify.
 *
 * ## Why the cache is not cleared on success
 *
 * A decision is time-dependent — evidence expires and the gate reads the server's clock — so
 * `requestAuthorization` sends `cache: "no-store"`. This module's cache lives for the life of the
 * page load, which is the same window in which one render pass happens; a reload asks again. It
 * is a coalescing device, not a store of truth.
 *
 * ## Why a failed request is cached as a value rather than retried per row
 *
 * `createJsonCache` evicts rejected promises, but `requestAuthorization` resolves with a failure
 * outcome rather than rejecting — by design, because a dead endpoint is an answer about this
 * deployment. So the failure is cached like any other outcome, and the six rows of one page
 * render the same sentence instead of each producing its own slightly different one. A retry is
 * a reload, which is what the sentence tells the reader to do.
 */
import { createJsonCache } from "../../state/json-cache.js";
import { requestAuthorization } from "../../state/authorization-client.js";
import type { AuthorizationOutcome } from "../../state/authorization-client.js";

/**
 * The model the decision is asked about.
 *
 * §7.2 compares the requested model against the authorized family and reads nothing else, so the
 * answer depends on the pool's own mechanism rather than on the form. `modelFor` is the existing
 * rule the configurator uses to pick the engine, and reusing it here means Discover cannot ask
 * about a model the Planner would never request for that pool.
 */
export type DecisionRequest = {
  readonly pool: string;
  readonly date: string;
  readonly model: "cp" | "clmm";
};

/** Outcomes by `pool|date|model`, coalescing concurrent callers. */
const decisions = createJsonCache<AuthorizationOutcome>();

/** A stable key for one decision. The separator cannot appear in any of the three fields. */
function keyOf(request: DecisionRequest): string {
  return `${request.pool}|${request.date}|${request.model}`;
}

/**
 * The server's decision for one pool, or the reason it could not be obtained.
 *
 * Always resolves. A caller therefore never has to distinguish "the fetch failed" from "the
 * server refused" — that distinction is already carried inside `AuthorizationOutcome`, which is
 * where it belongs, because only the client knows which failures are about the connection and
 * which are about the pool.
 */
export function loadDecision(request: DecisionRequest): Promise<AuthorizationOutcome> {
  return decisions.load(keyOf(request), () => requestAuthorization(request));
}

/** Test-only: forget every cached decision, so a case can supply its own answers. */
export function resetDecisionCache(): void {
  decisions.clear();
}
