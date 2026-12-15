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
 * Finding generation is in `verify-findings.ts` to keep this file under 150 lines.
 */
import { simulate } from "../core/engine/simulate.js";
import { digestWith } from "../core/hash/digest.js";
import { snapshotHashPayload } from "../core/hash/snapshot-payload.js";
import { decideLegacyPin } from "../core/receipt/legacy-pin.js";
import { decideConfigVerdict } from "../core/receipt/config-verdict.js";
import { recomputeReceipt } from "./replay-receipt.js";
import { describeFindings } from "./verify-findings.js";
import type { PinVerdict } from "../core/receipt/legacy-pin.js";
import type { ConfigVerdict } from "../core/receipt/config-verdict.js";
import type { Receipt } from "./build-receipt.js";
import type { Hasher } from "../core/hash/digest.js";
import type { AmbangConfig } from "../core/types/config.js";
import type { Snapshot } from "../core/types/snapshot.js";

export type VerifyDeps = {
  readonly readSnapshot: (pool: string, date: string) => Snapshot;
  readonly hasher: Hasher;
  readonly engineVersion: string;
  readonly config: AmbangConfig;
  readonly readPins: () => unknown;
};

export type VerifyResult = {
  readonly isMatch: boolean;
  readonly computedHash: string;
  readonly storedHash: string;
  readonly snapshotOk: boolean;
  readonly shape: "legacy" | "v2" | null;
  readonly pin: PinVerdict;
  readonly configVerdict: ConfigVerdict;
  readonly notes: readonly string[];
};

type Rebuild = {
  readonly shape: "legacy" | "v2" | null;
  readonly resultHash: string;
  readonly problems: readonly string[];
};

export async function verifyResult(deps: VerifyDeps, receipt: Receipt): Promise<VerifyResult> {
  const snapshot = deps.readSnapshot(receipt.pool, receipt.date);
  const actualSnapshotHash = digestWith(deps.hasher, snapshotHashPayload(snapshot));
  const snapshotOk = actualSnapshotHash === snapshot.canonicalHash;
  const rebuilt = rebuild(deps, receipt, snapshot, actualSnapshotHash);
  const pin = decideLegacyPin({ receipt, pinFile: deps.readPins(), hasher: deps.hasher });
  const configVerdict = decideConfigVerdict({
    receipt,
    currentDigest: digestWith(deps.hasher, deps.config),
  });

  const notes = describeFindings({
    engineVersion: deps.engineVersion,
    receipt,
    actualSnapshotHash,
    snapshotOk,
    resultHash: rebuilt.resultHash,
    resultShape: rebuilt.shape,
    resultProblems: rebuilt.problems,
    pin,
    configVerdict,
  });

  return {
    isMatch: notes.length === 0,
    computedHash: rebuilt.resultHash,
    storedHash: receipt.resultHash,
    snapshotOk,
    shape: rebuilt.shape,
    pin,
    configVerdict,
    notes,
  };
}

function rebuild(
  deps: VerifyDeps,
  receipt: Receipt,
  snapshot: Snapshot,
  actualSnapshotHash: string,
): Rebuild {
  const result = simulate({
    pool: snapshot.pool,
    candles: snapshot.series.day,
    params: receipt.params,
    config: deps.config,
    now: receipt.createdAt,
    resultId: receipt.resultId,
  });

  const outcome = recomputeReceipt({
    receipt: { ...receipt, snapshotHash: actualSnapshotHash },
    result,
    hasher: deps.hasher,
  });

  if (outcome.kind === "malformed") {
    return { shape: null, resultHash: "", problems: outcome.problems };
  }

  return { shape: outcome.shape, resultHash: outcome.resultHash, problems: [] };
}
