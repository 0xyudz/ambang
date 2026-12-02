/**
 * The receipt a simulation produces.
 *
 * ## What the hash covers, and what it deliberately does not
 *
 * `resultHash = sha256(canonicalize({ engineVersion, snapshotHash, params, result }))`.
 *
 * `resultId` and `createdAt` are **outside** the hash. Two runs over the same
 * snapshot with the same params must produce the same `resultHash` on different
 * days; the hash proves the computation, not the clock. A hash that moved with
 * `createdAt` would only prove that a receipt was created, which is not the
 * claim.
 *
 * ## Why the result is not stored in the receipt
 *
 * The receipt carries the hash, not the `SimulateOutput`. A verifier recomputes the
 * result from the committed snapshot and the params, then rebuilds the hash.
 * Storing the result and hashing it would only prove that the receipt was not
 * edited after it was written; recomputing proves that the engine actually
 * produces the number. The stronger claim is the one worth making.
 *
 * ## `pool` and `date` are locators, not hashed evidence
 *
 * They say which committed snapshot to read. They are outside the hash because
 * `snapshotHash` already commits to the snapshot's full contents, and adding the
 * locator would make the hash change if a snapshot were ever moved. Without them
 * a verifier holding only a receipt could not find the snapshot it names.
 */
import { digestWith } from "../core/hash/digest.js";
import type { Hasher } from "../core/hash/digest.js";
import type { SimParams } from "../core/types/sim-params.js";
import type { SimulateOutput } from "../core/types/simulate-io.js";

export type Receipt = {
  readonly resultId: string;
  readonly engineVersion: string;
  readonly snapshotHash: string;
  /** Pool address, used to locate `data/snapshots/{pool}/{date}.json`. */
  readonly pool: string;
  /** `YYYY-MM-DD`, used to locate `data/snapshots/{pool}/{date}.json`. */
  readonly date: string;
  readonly params: SimParams;
  readonly resultHash: string;
  /** ISO8601. Outside the hash, so the hash does not move with the clock. */
  readonly createdAt: string;
};

export type BuildReceiptInput = {
  readonly resultId: string;
  readonly engineVersion: string;
  readonly snapshotHash: string;
  readonly pool: string;
  readonly date: string;
  readonly params: SimParams;
  readonly result: SimulateOutput;
  readonly createdAt: string;
  readonly hasher: Hasher;
};

export function buildReceipt(input: BuildReceiptInput): Receipt {
  const resultHash = digestWith(input.hasher, {
    engineVersion: input.engineVersion,
    snapshotHash: input.snapshotHash,
    params: input.params,
    result: input.result,
  });

  return {
    resultId: input.resultId,
    engineVersion: input.engineVersion,
    snapshotHash: input.snapshotHash,
    pool: input.pool,
    date: input.date,
    params: input.params,
    resultHash,
    createdAt: input.createdAt,
  };
}
