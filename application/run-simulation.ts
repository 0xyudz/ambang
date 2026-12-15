/**
 * The one use case that turns a snapshot into a result and a receipt.
 *
 * Order is the evidence chain: read the snapshot, prove it matches its own hash,
 * obtain an authorization, simulate, build the receipt. Nothing is simulated before
 * the snapshot is verified, because a number computed from a file that fails its own
 * hash is unverifiable no matter how correct the arithmetic is — and nothing is
 * simulated before an authorization exists, because a receipt for an unclassified
 * pool would claim a mechanism was identified when it was not.
 *
 * The engine is pure; this function is the I/O edge. It injects the clock and the
 * id so `simulate` never reads either, and it owns the decision to refuse a
 * tampered snapshot.
 *
 * ## Why the authorization is computed here rather than supplied
 *
 * Before Stage C this function asked an injected port for an authorization. That made
 * the boundary testable and it made it forgeable: a caller could inject a port that
 * answered `authorized` without anything being classified, and this function had no
 * way to tell. The tests did exactly that, deliberately, and the result was
 * indistinguishable from a real authorization everywhere downstream.
 *
 * Stage C replaced the port with `gateRun` (Phase 3.12 §7.1 steps 2–4). The caller
 * no longer supplies a verdict; it supplies the **evidence** — the committed
 * registry and its artifacts — and the authorization is computed from `classify()`
 * over it. A caller can therefore forge a registry, which is refused by R01/R14/R15
 * like any other bad input, but it cannot forge an authorization, because nothing in
 * this chain accepts one.
 *
 * ## Why the authorization itself now lives in `authorize-simulation.ts`
 *
 * Because it used to exist in two places. This function computed it from the merged
 * registry, and the browser computed it again from the raw committed file, which never
 * carries the deployment's freshness policy — so the browser refused every pool with
 * R36 before a request was ever sent, and a correctly configured operator could never
 * run anything. The decision now has exactly one implementation, `authorizeSimulation`,
 * which both this use case and the decision route call. The browser asks the server
 * what the answer is instead of computing a second answer of its own.
 */
import { simulate } from "../core/engine/simulate.js";
import { requireRun, RunRefused } from "../core/engine/gate/require-run.js";
import { digestWith } from "../core/hash/digest.js";
import { buildIssuanceReceipt } from "./build-receipt.js";
import { authorizeSimulation } from "./authorize-simulation.js";
import { SimulationRefused } from "./simulation-refused.js";
import type { AuthorizeDeps, AuthorizedSimulation } from "./authorize-simulation.js";
import type { IssuedReceipt } from "./build-receipt.js";
import type { Authorization, RunGate } from "../core/types/authorization.js";
import type { AmbangConfig } from "../core/types/config.js";
import type { SimParams } from "../core/types/sim-params.js";
import type { Snapshot } from "../core/types/snapshot.js";
import type { SimulateOutput } from "../core/types/simulate-io.js";

/**
 * Re-exported so existing importers keep one path to the refusal type.
 *
 * The class now lives in `simulation-refused.ts` so the data checks in
 * `simulation-refusals.ts` can throw it without importing this module.
 */
export { SimulationRefused };

/**
 * Everything the run needs on top of authorization.
 *
 * It **extends** `AuthorizeDeps` rather than restating the seven fields, so a change to
 * what authorization requires cannot be made in one place and forgotten in the other. The
 * three extra fields are exactly the ones a receipt needs and a decision does not: the id
 * source, the engine version, and the config the numbers were produced under.
 */
export type RunSimulationDeps = AuthorizeDeps & {
  readonly newId: () => string;
  readonly engineVersion: string;
  /** The engine reads config, so the caller supplies it. */
  readonly config: AmbangConfig;
};

export type RunSimulationRequest = {
  readonly pool: string;
  readonly date: string;
  readonly params: SimParams;
};

export type RunSimulationResult = {
  readonly output: SimulateOutput;
  readonly receipt: IssuedReceipt;
  readonly snapshot: Snapshot;
};

/**
 * Authorizes, then simulates, then mints the receipt.
 *
 * The order matters and is not negotiable: `authorizeSimulation` refuses a tampered
 * snapshot, a snapshot describing another pool (R45), an unsigned registry (R49), the
 * wrong cluster (R50) and an unclassified pool, all before `simulate` is called. A
 * refused classification is returned by that function as a value and converted here into
 * the thrown refusal the run path has always used, so no caller has to handle two failure
 * channels.
 */
export async function runSimulation(
  deps: RunSimulationDeps,
  request: RunSimulationRequest,
): Promise<RunSimulationResult> {
  const decision: AuthorizedSimulation = await authorizeSimulation(deps, request);
  const { snapshot, asOf, gate } = decision;
  const authorization = authorizationOf(gate);

  // One id, minted once, after the decision. A caller that has no authorization never
  // reaches this line, so no id is spent on a run that will not happen.
  const resultId = deps.newId();

  const output = simulate({
    pool: snapshot.pool,
    candles: snapshot.series.day,
    params: request.params,
    config: deps.config,
    now: asOf,
    resultId,
  });

  return {
    output,
    snapshot,
    receipt: buildIssuanceReceipt({
      resultId,
      engineVersion: deps.engineVersion,
      snapshotHash: snapshot.canonicalHash,
      pool: request.pool,
      date: request.date,
      params: request.params,
      result: output,
      createdAt: asOf,
      authorization,
      // P2-a: the config the numbers were produced under, bound into the receipt.
      // Computed here because this is the one place that holds the config and issues.
      configDigest: digestWith(deps.hasher, deps.config),
      hasher: deps.hasher,
    }),
  };
}

/**
 * The authorization behind the decision, or the thrown refusal the run path uses.
 *
 * ## Why this goes through `requireRun` instead of reading `gate.ok`
 *
 * A bare `if (!gate.ok) throw` would refuse exactly as correctly and would be invisible to
 * `scripts/lib/no-bypass-rules.mjs`, which requires every engine call site to call a gate
 * primitive it can resolve through that primitive's own definition module. This is the one file
 * that mints receipts, so it is the last place the structural proof may lose sight of — the scan
 * would then report the tree as clean while this site had no gate it could see.
 *
 * ## Why `RunRefused` is converted here rather than propagated
 *
 * `RunRefused` is a violated precondition inside `core/`; `SimulationRefused` is the use case's
 * refusal. Callers of `runSimulation` handle the second and have never handled the first, and
 * `respond.ts` maps `SimulationRefused` to the `authorization` refusal kind. Keeping the
 * conversion at this one call site preserves that single failure channel.
 */
function authorizationOf(gate: RunGate): Authorization {
  try {
    return requireRun(gate);
  } catch (error) {
    if (error instanceof RunRefused) throw new SimulationRefused(error.rule, error.reason);
    throw error;
  }
}
