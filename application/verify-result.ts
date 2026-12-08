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
 * The recomputation is seeded with the **snapshot's actual hash**, not the receipt's
 * claimed `snapshotHash`, so the two questions stay separate: "does the engine
 * reproduce this result from this data" and "does the receipt name the right data".
 * A receipt pointing at a file it never read therefore fails both ways.
 *
 * ## Why the hash is rebuilt by `recomputeReceipt` rather than here
 *
 * Phase 3.11 measured that this file and `scripts/verify.mjs` each had their own
 * copy of the rebuild, so "what payload does a receipt hash over" had two answers.
 * The rebuild now lives in `application/replay-receipt.ts`, which dispatches on the
 * receipt's shape, and both verifiers call it. A legacy receipt hashes the frozen
 * four-key payload; an issued receipt hashes the six-key one with its own recorded
 * authorization. Neither verifier decides that for itself any more.
 *
 * ## Why a legacy receipt additionally needs a pin (P3)
 *
 * Recomputation cannot tell a genuine historical receipt from a v2 receipt whose
 * `schema` and `authorization` were deleted and whose `resultHash` was recomputed
 * over the legacy payload. Both are internally consistent. The only thing that
 * separates them is a commitment made **before** v2 existed: the full-receipt pin in
 * `data/receipts/legacy-pins.json` (Phase 3.12 §8.1 P3, §8.3).
 *
 * So a legacy receipt must satisfy two independent checks — its pin must be
 * committed, and its `resultHash` must recompute — and this file applies the pin
 * check through `decideLegacyPin` in `core/`, so the offline CLI applies exactly the
 * same rule rather than its own copy of it.
 */
import { simulate } from "../core/engine/simulate.js";
import { digestWith } from "../core/hash/digest.js";
import { snapshotHashPayload } from "../core/hash/snapshot-payload.js";
import { decideLegacyPin } from "../core/receipt/legacy-pin.js";
import { recomputeReceipt } from "./replay-receipt.js";
import type { PinVerdict } from "../core/receipt/legacy-pin.js";
import type { Receipt } from "./build-receipt.js";
import type { Hasher } from "../core/hash/digest.js";
import type { AmbangConfig } from "../core/types/config.js";
import type { Snapshot } from "../core/types/snapshot.js";

export type VerifyDeps = {
  readonly readSnapshot: (pool: string, date: string) => Snapshot;
  readonly hasher: Hasher;
  readonly engineVersion: string;
  readonly config: AmbangConfig;
  /**
   * The committed legacy pin set, or `null` when none is committed.
   *
   * A function so the read happens at verification time and a missing file is a
   * decision (`legacy-receipt-unpinned`) rather than a load-time failure.
   */
  readonly readPins: () => unknown;
};

export type VerifyResult = {
  readonly isMatch: boolean;
  /** The hash rebuilt from the snapshot and params. Empty when the shape is unusable. */
  readonly computedHash: string;
  readonly storedHash: string;
  readonly snapshotOk: boolean;
  /** Which contract the receipt was issued under. `null` when it could not be read. */
  readonly shape: "legacy" | "v2" | null;
  /**
   * The P3 verdict for a legacy receipt. `not-legacy` for a v2 receipt, which is not
   * subject to the pin rule.
   */
  readonly pin: PinVerdict;
  readonly notes: readonly string[];
};

/** What the rebuild produced: a hash, or the reasons there is none. */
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
  const notes = describeFindings({ deps, receipt, actualSnapshotHash, snapshotOk, rebuilt, pin });

  return {
    isMatch: notes.length === 0,
    computedHash: rebuilt.resultHash,
    storedHash: receipt.resultHash,
    snapshotOk,
    shape: rebuilt.shape,
    pin,
    notes,
  };
}

/**
 * Runs the engine and asks `recomputeReceipt` to rebuild the hash.
 *
 * The receipt is re-stamped with the snapshot's **actual** hash before replay, which
 * is what keeps "the engine reproduces this result" independent of "the receipt
 * names the right file". The shape and the authorization are untouched, so the
 * replay still hashes whichever payload the receipt was issued under.
 */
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

type FindingInput = {
  readonly deps: VerifyDeps;
  readonly receipt: Receipt;
  readonly actualSnapshotHash: string;
  readonly snapshotOk: boolean;
  readonly rebuilt: Rebuild;
  readonly pin: PinVerdict;
};

/**
 * The P3 refusal, as a finding, or nothing when the pin rule did not refuse.
 *
 * A separate function because the sentence is long and the branching in
 * `describeFindings` is about the receipt's own fields; keeping the two apart is what
 * keeps both readable. The wording names the reason (which carries the computed pin), so
 * a reader can see *which* digest failed to match rather than having to trust that a
 * comparison happened.
 */
function pinFinding(pin: PinVerdict): readonly string[] {
  if (pin.kind !== "unpinned") return [];

  return [
    `This legacy receipt is not in the committed pin set (${pin.reason}). ` +
      "A historical receipt is accepted only when its canonical field values were pinned " +
      "before the v2 contract existed, so a receipt cannot be moved onto the legacy path by " +
      "deleting its schema and authorization.",
  ];
}

/**
 * One sentence per discrepancy. Empty means the receipt verifies.
 *
 * The pin finding is pushed **first** for a legacy receipt, because it is the more
 * fundamental of the two: a receipt that was never committed is not a receipt whose
 * hash is worth discussing. A reader who saw only "resultHash differs" on an
 * unpinned receipt would look for an arithmetic problem that is not there.
 */
function describeFindings(input: FindingInput): readonly string[] {
  const { deps, receipt, actualSnapshotHash, snapshotOk, rebuilt, pin } = input;
  const notes: string[] = [];

  notes.push(...pinFinding(pin));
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

  // An unreadable shape has no hash to compare, and comparing against the empty
  // string would report a second, misleading "resultHash differs" finding.
  if (rebuilt.shape === null) {
    notes.push(`Receipt shape is unusable: ${rebuilt.problems.join("; ")}.`);
    return notes;
  }

  if (rebuilt.resultHash !== receipt.resultHash) {
    notes.push(
      `resultHash differs: stored ${receipt.resultHash}, computed ${rebuilt.resultHash}. ` +
        "The snapshot, params, or result changed.",
    );
  }

  return notes;
}
