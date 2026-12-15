/**
 * Finding generation for receipt verification.
 *
 * Split from `verify-result.ts` to keep both files under the 150-line limit.
 */
import type { PinVerdict } from "../core/receipt/legacy-pin.js";
import type { ConfigVerdict } from "../core/receipt/config-verdict.js";
import type { Receipt } from "./build-receipt.js";

export type FindingInput = {
  readonly engineVersion: string;
  readonly receipt: Receipt;
  readonly actualSnapshotHash: string;
  readonly snapshotOk: boolean;
  readonly resultHash: string;
  readonly resultShape: "legacy" | "v2" | null;
  readonly resultProblems: readonly string[];
  readonly pin: PinVerdict;
  readonly configVerdict: ConfigVerdict;
};

function pinFinding(pin: PinVerdict): readonly string[] {
  if (pin.kind !== "unpinned") return [];
  return [
    `This legacy receipt is not in the committed pin set (${pin.reason}). ` +
      "A historical receipt is accepted only when its canonical field values were pinned " +
      "before the v2 contract existed, so a receipt cannot be moved onto the legacy path by " +
      "deleting its schema and authorization.",
  ];
}

function integrityFindings(input: FindingInput): readonly string[] {
  const { receipt, actualSnapshotHash, snapshotOk, resultHash, resultShape, resultProblems, engineVersion } = input;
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
  if (receipt.engineVersion !== engineVersion) {
    notes.push(
      `Receipt engineVersion ${receipt.engineVersion} differs from this verifier's ` +
        `${engineVersion}.`,
    );
  }

  if (resultShape === null) {
    notes.push(`Receipt shape is unusable: ${resultProblems.join("; ")}.`);
    return notes;
  }

  if (resultHash !== receipt.resultHash) {
    notes.push(
      `resultHash differs: stored ${receipt.resultHash}, computed ${resultHash}. ` +
        "The snapshot, params, or result changed.",
    );
  }

  return notes;
}

function configFinding(configVerdict: ConfigVerdict): readonly string[] {
  if (configVerdict.kind === "match" || configVerdict.kind === "not-recorded") return [];
  if (configVerdict.kind === "mismatch") {
    return [
      `Receipt configDigest differs: recorded ${configVerdict.recorded}, ` +
        `current ${configVerdict.current}. The receipt was issued under a different configuration.`,
    ];
  }
  return [`Configuration verification unsupported: ${configVerdict.reason}.`];
}

export function describeFindings(input: FindingInput): readonly string[] {
  const notes: string[] = [];
  notes.push(...pinFinding(input.pin));
  notes.push(...integrityFindings(input));
  notes.push(...configFinding(input.configVerdict));
  return notes;
}
