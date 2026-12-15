/**
 * `POST /api/simulation/authorize`: the server's decision, without the run.
 *
 * ## Why this route exists
 *
 * The browser used to answer "may this pool be simulated" itself, by classifying against the
 * raw committed `registry.json`. That file never carries the deployment's freshness policy —
 * an operator supplies it through the environment, and the server merges it before
 * classifying — so the browser's answer was R36 for every pool while the server's answer was
 * "granted". The screen therefore refused a run the server would have allowed, and no
 * operator setting could change it.
 *
 * The fix is not to ship the merged registry to the browser. It is to ask the server, which
 * already holds the policy, the trust anchor and the clock. This route returns exactly the
 * decision `POST /api/simulation/run` would act on, computed by the same
 * `authorizeSimulation`, so the screen and the run cannot disagree.
 *
 * ## Why the decision is returned rather than a receipt
 *
 * A receipt is proof that a run happened. This answers a question that precedes the run, and
 * the answer is time-dependent: evidence expires, so a cached "granted" would outlive the
 * policy it was computed under. The response is therefore `no-store`, like the run route.
 *
 * ## Why a refused pool is a 200 carrying `ok: true`
 *
 * The request succeeded. The *answer* is that the pool may not be simulated, and that answer
 * is data — the browser renders it, it does not retry it. A 403 here would be
 * indistinguishable from "the endpoint refused your request", which is a different fact with
 * a different fix. The distinction is carried by `data.ok`, and the HTTP status stays about
 * transport.
 *
 * ## Why this route cannot mint a receipt
 *
 * `authorizeSimulation` takes `AuthorizeDeps`, which has no id source, no engine version and
 * no engine config. There is no value in scope from which a receipt could be built, so
 * "this route does not issue" is a fact about its dependencies rather than a convention.
 */
import { authorizeSimulation } from "../authorize-simulation.js";
import { createSimulationDeps } from "./deps.js";
import { parseAuthorizeRequest } from "./authorize-request.js";
import { readJsonBody } from "./parse.js";
import { refusalResponse, respond, toRefusal } from "./respond.js";
import type { AuthorizeDeps } from "../authorize-simulation.js";
import type { SimulationEnv } from "./deps.js";

/**
 * The decision for one pool, date and model.
 *
 * `POST` only, for the same reason the run route is: the request carries a date and a model,
 * and a GET would put them in a URL that intermediaries log and cache.
 */
export async function handleAuthorization(
  request: Request,
  env: SimulationEnv,
): Promise<Response> {
  if (request.method !== "POST") {
    return refusalResponse("request", "Authorization is decided with POST.", 405, { allow: "POST" });
  }

  const built = createSimulationDeps(env);
  if (!built.ok) return refusalResponse("configuration", built.reason);

  return authorizeWithDeps(request, built.deps);
}

/**
 * The body of the route, over an already-built dependency set.
 *
 * `deps` is typed `AuthorizeDeps`, so the run-only fields `createSimulationDeps` also
 * returns are invisible here. That is deliberate: a future edit that tried to mint something
 * from this route would have to widen the type first, which is a visible change rather than
 * an accident.
 */
export async function authorizeWithDeps(
  request: Request,
  deps: AuthorizeDeps,
): Promise<Response> {
  const body = await readJsonBody(request);
  if (!body.ok) return refusalResponse("request", body.reason);

  const parsed = parseAuthorizeRequest(body.value);
  if (!parsed.ok) return refusalResponse("request", parsed.reason);

  try {
    const decision = await authorizeSimulation(deps, parsed.request);

    return respond({ ok: true, data: decision.gate }, 200);
  } catch (error) {
    return respond(toRefusal(error));
  }
}
