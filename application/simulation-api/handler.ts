/**
 * The trusted simulation boundary: one request in, one decision out.
 *
 * ## What makes this a boundary rather than a helper
 *
 * Everything that decides whether a run may happen is on this side of the
 * network: the snapshot is read from committed files, the evidence is read from
 * `data/registry/`, the instant comes from the process clock, and the
 * authorization is computed by `gateRun` from those bytes. The caller supplies a
 * pool, a date and eight numbers. It cannot supply a classification, a receipt, a
 * verdict or an instant, and `parse.ts` refuses a body that tries.
 *
 * That is the whole of WS-1: the browser gate still runs, so a reader is told
 * "not authorized" before a request is even sent, but it is now a courtesy. A
 * modified client that skips it reaches this function and is refused here, by the
 * same rules, because this function is the only thing that can mint a receipt.
 *
 * ## Why the refusal vocabulary is in `respond.ts` rather than here
 *
 * Because `POST /api/simulation/authorize` reports the same refusals about the same
 * evidence, and a screen that asks for a decision must not describe a refusal differently
 * from a screen that asks for a run. The kind vocabulary, the status map and the sentence
 * wording are shared; each route decides only what to do with the answer.
 */
import { runSimulation } from "../run-simulation.js";
import { createSimulationDeps } from "./deps.js";
import { parseRunRequest, readJsonBody } from "./parse.js";
import { refusalResponse, respond, toRefusal } from "./respond.js";
import type { SimulationEnv } from "./deps.js";
import type { RunSimulationDeps } from "../run-simulation.js";

export type { RefusalKind, SimulationResponse } from "./respond.js";

/**
 * Handles one simulation request.
 *
 * The order matters and is not incidental: parse, then build deps, then run. A
 * malformed body is refused without touching the filesystem, and a deployment
 * with no readable config is refused before any snapshot is read, so neither
 * failure can be mistaken for the other.
 *
 * ## Why the deps are built here and not accepted from a caller
 *
 * `handleSimulation` is the production entry point and it takes an *environment*,
 * never a dependency set. That is the difference between a boundary and a
 * convention: there is no parameter through which a caller could supply its own
 * evidence, clock or hasher. `runWithDeps` below is the seam tests use, and it is
 * reachable only by importing this module directly — a test, not a client.
 */
export async function handleSimulation(
  request: Request,
  env: SimulationEnv,
): Promise<Response> {
  if (request.method !== "POST") {
    return refusalResponse("request", "Simulations are run with POST.", 405, { allow: "POST" });
  }

  const built = createSimulationDeps(env);
  if (!built.ok) return refusalResponse("configuration", built.reason);

  return runWithDeps(request, built.deps);
}

/**
 * The body of the boundary, over an already-built dependency set.
 *
 * Split out so a test can drive the real parsing, the real refusal mapping and
 * the real `runSimulation` against fixture evidence. The positive control has to
 * exist somewhere: without a case that produces a receipt, every negative test
 * above would also pass on a boundary that refused unconditionally.
 */
export async function runWithDeps(
  request: Request,
  deps: RunSimulationDeps,
): Promise<Response> {
  const body = await readJsonBody(request);
  if (!body.ok) return refusalResponse("request", body.reason);

  const parsed = parseRunRequest(body.value);
  if (!parsed.ok) return refusalResponse("request", parsed.reason);

  try {
    const result = await runSimulation(deps, parsed.request);

    return respond(
      {
        ok: true,
        data: {
          output: result.output,
          receipt: result.receipt,
          snapshot: result.snapshot,
        },
      },
      200,
    );
  } catch (error) {
    return respond(toRefusal(error));
  }
}
