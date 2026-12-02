/**
 * The one use case that turns a snapshot into a result and a receipt.
 *
 * Order is the evidence chain: read the snapshot, prove it matches its own hash,
 * simulate, build the receipt. Nothing is simulated before the snapshot is verified,
 * because a number computed from a file that fails its own hash is unverifiable
 * no matter how correct the arithmetic is.
 *
 * The engine is pure; this function is the I/O edge. It injects the clock and the
 * id so `simulate` never reads either, and it owns the decision to refuse a
 * tampered snapshot.
 */
import { simulate } from "../core/engine/simulate.js";
import { digestWith } from "../core/hash/digest.js";
import { snapshotHashPayload } from "../adapters/storage/snapshot-reader.js";
import { buildReceipt } from "./build-receipt.js";
import type { Receipt } from "./build-receipt.js";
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
};

export type RunSimulationRequest = {
  readonly pool: string;
  readonly date: string;
  readonly params: SimParams;
};

export type RunSimulationResult = {
  readonly output: SimulateOutput;
  readonly receipt: Receipt;
  readonly snapshot: Snapshot;
};

export async function runSimulation(
  deps: RunSimulationDeps,
  request: RunSimulationRequest,
): Promise<RunSimulationResult> {
  const snapshot = deps.readSnapshot(request.pool, request.date);
  assertSnapshot(snapshot, request, deps.hasher);

  const now = deps.now();
  const resultId = deps.newId();
  const output = simulate({
    pool: snapshot.pool,
    candles: snapshot.series.day,
    params: request.params,
    config: deps.config,
    now,
    resultId,
  });

  const receipt = buildReceipt({
    resultId,
    engineVersion: deps.engineVersion,
    snapshotHash: snapshot.canonicalHash,
    pool: request.pool,
    date: request.date,
    params: request.params,
    result: output,
    createdAt: now,
    hasher: deps.hasher,
  });

  return { output, receipt, snapshot };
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
