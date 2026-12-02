/**
 * Recomputes a nota from the committed snapshot and says whether it matches.
 *
 * This never trusts the nota. It reads the snapshot the nota names, hashes the
 * snapshot's payload itself, re-runs the engine with the nota's params, rebuilds
 * the receipt and compares the two result hashes.
 *
 * A mismatch is a finding, not an exception: the caller gets `isMatch: false`
 * plus one sentence per discrepancy. Throwing would turn "this receipt does not
 * verify" into a crash, and the finding is the interesting part. A structurally
 * broken snapshot still throws, because a file that cannot be read cannot be
 * verified at all.
 *
 * The recomputation uses the **snapshot's actual hash**, not the nota's claimed
 * `snapshotHash`, so the two questions stay separate: "does the engine reproduce
 * this result from this data" and "does the receipt name the right data".
 */
import { simulate } from "../core/engine/simulate.js";
import { digestWith } from "../core/hash/digest.js";
import { snapshotHashPayload } from "../adapters/storage/snapshot-reader.js";
import { buildNota } from "./build-nota.js";
import type { Nota } from "./build-nota.js";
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

export async function verifyResult(deps: VerifyDeps, nota: Nota): Promise<VerifyResult> {
  const snapshot = deps.readSnapshot(nota.pool, nota.date);
  const actualSnapshotHash = digestWith(deps.hasher, snapshotHashPayload(snapshot));
  const snapshotOk = actualSnapshotHash === snapshot.canonicalHash;
  const computedHash = recompute(deps, nota, snapshot, actualSnapshotHash);
  const notes = describeFindings({ deps, nota, actualSnapshotHash, snapshotOk, computedHash });

  return {
    isMatch: notes.length === 0,
    computedHash,
    storedHash: nota.resultHash,
    snapshotOk,
    notes,
  };
}

/** Runs the engine and rebuilds the receipt, using the snapshot's real hash. */
function recompute(
  deps: VerifyDeps,
  nota: Nota,
  snapshot: Snapshot,
  snapshotHash: string,
): string {
  const result = simulate({
    pool: snapshot.pool,
    candles: snapshot.series.day,
    params: nota.params,
    config: deps.config,
    now: nota.createdAt,
    resultId: nota.resultId,
  });

  return buildNota({
    resultId: nota.resultId,
    engineVersion: nota.engineVersion,
    snapshotHash,
    pool: nota.pool,
    date: nota.date,
    params: nota.params,
    result,
    createdAt: nota.createdAt,
    hasher: deps.hasher,
  }).resultHash;
}

type FindingInput = {
  readonly deps: VerifyDeps;
  readonly nota: Nota;
  readonly actualSnapshotHash: string;
  readonly snapshotOk: boolean;
  readonly computedHash: string;
};

/** One sentence per discrepancy. Empty means the nota verifies. */
function describeFindings(input: FindingInput): readonly string[] {
  const { deps, nota, actualSnapshotHash, snapshotOk, computedHash } = input;
  const notes: string[] = [];

  if (!snapshotOk) {
    notes.push(`Snapshot ${nota.pool}/${nota.date} does not match its stored canonicalHash.`);
  }
  if (nota.snapshotHash !== actualSnapshotHash) {
    notes.push(
      `Nota snapshotHash ${nota.snapshotHash} differs from the snapshot's computed hash ` +
        `${actualSnapshotHash}.`,
    );
  }
  if (nota.engineVersion !== deps.engineVersion) {
    notes.push(
      `Nota engineVersion ${nota.engineVersion} differs from this verifier's ` +
        `${deps.engineVersion}.`,
    );
  }
  if (computedHash !== nota.resultHash) {
    notes.push(
      `resultHash differs: stored ${nota.resultHash}, computed ${computedHash}. ` +
        "The snapshot, params, or result changed.",
    );
  }

  return notes;
}
