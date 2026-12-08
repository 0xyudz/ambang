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
 * registry and its artifacts — and the authorization is computed here from
 * `classify()` over it. A caller can therefore forge a registry, which is refused by
 * R01/R14/R15 like any other bad input, but it cannot forge an authorization, because
 * nothing in this chain accepts one.
 *
 * Production reads the evidence from `data/registry/` and `data/evidence/`, neither of
 * which exists in this repository (P-1, P-2). So `classify` refuses every committed
 * pool with R01 and **no receipt can be issued today** — the correct outcome under the
 * Standard S contract rather than a gap.
 */
import { simulate } from "../core/engine/simulate.js";
import { digestWith } from "../core/hash/digest.js";
import { snapshotHashPayload } from "../core/hash/snapshot-payload.js";
import { buildIssuanceReceipt } from "./build-receipt.js";
import { gateRun } from "./gate-run.js";
import type { GateEvidence } from "./gate-run.js";
import type { IssuedReceipt } from "./build-receipt.js";
import type { Authorization } from "../core/types/authorization.js";
import type { Hasher } from "../core/hash/digest.js";
import type { AmbangConfig } from "../core/types/config.js";
import type { SimParams } from "../core/types/sim-params.js";
import type { Snapshot } from "../core/types/snapshot.js";
import type { SimulateOutput } from "../core/types/simulate-io.js";

export type RunSimulationDeps = {
  readonly readSnapshot: (pool: string, date: string) => Snapshot;
  readonly hasher: Hasher;
  readonly now: () => string;
  readonly newId: () => string;
  readonly engineVersion: string;
  /** The engine reads config, so the caller supplies it. */
  readonly config: AmbangConfig;
  /**
   * Reads the committed registry and its evidence artifacts.
   *
   * A function rather than a value so the read happens at run time and a missing
   * directory is a decision `classify` makes rather than a load-time failure. The
   * values inside are `unknown`: they are parsed JSON, and R01 is where that stops
   * being an assumption.
   */
  readonly readEvidence: () => GateEvidence;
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
 * A refusal, as a thrown error.
 *
 * Thrown rather than returned because every caller of `runSimulation` already
 * handles a thrown error — a tampered snapshot throws today, and the result page
 * turns any throw into a sentence. Adding a second failure channel would mean two
 * error paths to keep in step.
 */
export class SimulationRefused extends Error {
  readonly rule: string;

  constructor(rule: string, reason: string) {
    super(`${reason} (rule ${rule}).`);
    this.name = "SimulationRefused";
    this.rule = rule;
  }
}

export async function runSimulation(
  deps: RunSimulationDeps,
  request: RunSimulationRequest,
): Promise<RunSimulationResult> {
  const snapshot = deps.readSnapshot(request.pool, request.date);
  assertSnapshot(snapshot, request, deps.hasher);

  const now = deps.now();
  const resultId = deps.newId();
  const authorization = authorize(deps, request, snapshot, now);

  const output = simulate({
    pool: snapshot.pool,
    candles: snapshot.series.day,
    params: request.params,
    config: deps.config,
    now,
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
      createdAt: now,
      authorization,
      hasher: deps.hasher,
    }),
  };
}

/**
 * Decides the gate, and turns a refusal into the one error type callers handle.
 *
 * The gate is computed here from the evidence rather than injected, so a caller
 * cannot hand in a verdict. `asOf` is `deps.now()`, never a value the request
 * carried: a historical instant would let stale evidence authorize a fresh run
 * (Phase 3.12 H5).
 */
function authorize(
  deps: RunSimulationDeps,
  request: RunSimulationRequest,
  snapshot: Snapshot,
  asOf: string,
): Authorization {
  const gate = gateRun({
    evidence: deps.readEvidence(),
    pool: request.pool,
    snapshotType: snapshot.pool.type,
    params: request.params,
    asOf,
    hasher: deps.hasher,
  });

  if (!gate.ok) throw new SimulationRefused(gate.rule, gate.reason);

  return gate.authorization;
}

/**
 * Refuses a snapshot that does not match its own `canonicalHash`.
 *
 * The message names the pool, the date, the stored hash and the computed one, so
 * a failure says which file is wrong instead of only that something is. The
 * computed value comes from the same `snapshotHashPayload` definition the reader
 * and verifier use, so there is one answer to "what does the hash cover".
 */
function assertSnapshot(
  snapshot: Snapshot,
  request: RunSimulationRequest,
  hasher: Hasher,
): void {
  const computed = digestWith(hasher, snapshotHashPayload(snapshot));
  if (computed === snapshot.canonicalHash) return;

  throw new Error(
    `runSimulation: snapshot ${request.pool}/${request.date} failed its own hash ` +
      `(stored ${snapshot.canonicalHash}, computed ${computed}). ` +
      "Refusing to simulate data that cannot be verified.",
  );
}
