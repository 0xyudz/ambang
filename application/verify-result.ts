/**
 * Recomputes a receipt from the committed snapshot and says whether it matches.
 *
 * This never trusts the receipt. It reads the snapshot the receipt names, hashes the
 * snapshot's payload itself, re-runs the engine with the receipt's params, rebuilds
 * the receipt and compares the two result hashes.
 *
 * A mismatch is a finding, not an exception: the caller gets `isMatch: false`
 * plus one sentence per discrepancy. Throwing would turn "this receipt does not
 * verify" into a crash, and the finding is the interesting part. A structurally
 * broken snapshot still throws, because a file that cannot be read cannot be
 * verified at all.
 *
 * The recomputation uses the **snapshot's actual hash**, not the receipt's claimed
 * `snapshotHash`, so the two questions stay separate: "does the engine reproduce
 * this result from this data" and "does the receipt name the right data".
 */
import { simulate } from "../core/engine/simulate.js";
import { digestWith } from "../core/hash/digest.js";
import { snapshotHashPayload } from "../adapters/storage/snapshot-reader.js";
import { buildReceipt } from "./build-receipt.js";
import type { Receipt } from "./build-receipt.js";
import type { Hasher } from "../core/hash/digest.js";
import type { AmbangConfig } from "../core/types/config.js";
import type { Snapshot } from "../core/types/snapshot.js";

export type VerifyDeps = {
  readonly readSnapshot: (pool: string, date: string) => Snapshot;
  readonly hasher: Hasher;
  readonly engineVersion: string;
  readonly config: AmbangConfig;
};

export type VerifyResult = {
  readonly isMatch: boolean;
  readonly computedHash: string;
  readonly storedHash: string;
  readonly snapshotOk: boolean;
  readonly notes: readonly string[];
};

export async function verifyResult(deps: VerifyDeps, receipt: Receipt): Promise<VerifyResult> {
  const snapshot = deps.readSnapshot(receipt.pool, receipt.date);
  const actualSnapshotHash = digestWith(deps.hasher, snapshotHashPayload(snapshot));
  const snapshotOk = actualSnapshotHash === snapshot.canonicalHash;
  const computedHash = recompute(deps, receipt, snapshot, actualSnapshotHash);
  const notes = describeFindings({ deps, receipt, actualSnapshotHash, snapshotOk, computedHash });

  return {
    isMatch: notes.length === 0,
    computedHash,
    storedHash: receipt.resultHash,
    snapshotOk,
    notes,
  };
}

/** Runs the engine and rebuilds the receipt, using the snapshot's real hash. */
function recompute(
  deps: VerifyDeps,
  receipt: Receipt,
  snapshot: Snapshot,
  snapshotHash: string,
): string {
  const result = simulate({
    pool: snapshot.pool,
    candles: snapshot.series.day,
    params: receipt.params,
    config: deps.config,
    now: receipt.createdAt,
    resultId: receipt.resultId,
  });

  return buildReceipt({
    resultId: receipt.resultId,
    engineVersion: receipt.engineVersion,
    snapshotHash,
    pool: receipt.pool,
    date: receipt.date,
    params: receipt.params,
    result,
    createdAt: receipt.createdAt,
    hasher: deps.hasher,
  }).resultHash;
}

type FindingInput = {
  readonly deps: VerifyDeps;
  readonly receipt: Receipt;
  readonly actualSnapshotHash: string;
  readonly snapshotOk: boolean;
  readonly computedHash: string;
};

/** One sentence per discrepancy. Empty means the receipt verifies. */
function describeFindings(input: FindingInput): readonly string[] {
  const { deps, receipt, actualSnapshotHash, snapshotOk, computedHash } = input;
  const notes: string[] = [];

  if (!snapshotOk) {
    notes.push(`Snapshot ${receipt.pool}/${receipt.date} does not match its stored canonicalHash.`);
  }
  if (receipt.snapshotHash !== actualSnapshotHash) {
    notes.push(
      `Receipt snapshotHash ${receipt.snapshotHash} differs from the snapshot's computed hash ` +
        `${actualSnapshotHash}.`,
    );
  }
  if (receipt.engineVersion !== deps.engineVersion) {
    notes.push(
      `Receipt engineVersion ${receipt.engineVersion} differs from this verifier's ` +
        `${deps.engineVersion}.`,
    );
  }
  if (computedHash !== receipt.resultHash) {
    notes.push(
      `resultHash differs: stored ${receipt.resultHash}, computed ${computedHash}. ` +
        "The snapshot, params, or result changed.",
    );
  }

  return notes;
}
