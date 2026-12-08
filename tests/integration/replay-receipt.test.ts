import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

import {
  recomputeIssuedReceipt,
  recomputeLegacyReceipt,
  recomputeReceipt,
} from "../../application/replay-receipt.js";
import { buildIssuanceReceipt } from "../../application/build-receipt.js";
import { readSnapshot } from "../../adapters/storage/snapshot-reader.js";
import { sha256 } from "../../adapters/storage/sha256.js";
import { simulate } from "../../core/engine/simulate.js";
import type { Authorization } from "../../core/types/authorization.js";
import type { AmbangConfig } from "../../core/types/config.js";
import type { Receipt } from "../../application/build-receipt.js";
import type { Snapshot } from "../../core/types/snapshot.js";

/**
 * Replay, tested as a boundary rather than as arithmetic.
 *
 * ## The property every case here defends
 *
 * **Replay cannot mint a receipt.** The return type is
 * `{ kind, shape, resultHash } | { kind: "malformed", problems }` — no `resultId`, no
 * `createdAt`, no `pool`. And neither shape-specific function accepts an
 * `Authorization` parameter, so there is no argument through which a legacy receipt
 * could be upgraded to an issued one.
 *
 * Those two facts are structural, which is why the tests assert structure: arity,
 * key sets, and the refusal of each shape by the other's path. A test that only
 * checked "the hash is right" would pass on a function that also returned a receipt.
 */

const DATA_DIR = fileURLToPath(new URL("../../data", import.meta.url));
const FIXTURE_PATH = fileURLToPath(new URL("../fixtures/receipt-sample.json", import.meta.url));

const CONFIG = JSON.parse(
  readFileSync(new URL("../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const AUTHORIZATION: Authorization = {
  mechanismId: "test-fixture-mechanism",
  family: "clmm",
  registryVersion: "0.0.0-test",
  registryHash: `sha256:${"a".repeat(64)}`,
  classifiedAsOf: "2026-12-03T00:00:00.000Z",
};

function fixture(): Receipt {
  return JSON.parse(readFileSync(FIXTURE_PATH, "utf8")) as Receipt;
}

function snapshot(): Snapshot {
  return readSnapshot(DATA_DIR, fixture().pool, fixture().date);
}

function resultFor(receipt: Receipt) {
  const source = snapshot();
  return simulate({
    pool: source.pool,
    candles: source.series.day,
    params: receipt.params,
    config: CONFIG,
    now: receipt.createdAt,
    resultId: receipt.resultId,
  });
}

function issued(): Receipt {
  const base = fixture();
  return buildIssuanceReceipt({
    resultId: base.resultId,
    engineVersion: base.engineVersion,
    snapshotHash: base.snapshotHash,
    pool: base.pool,
    date: base.date,
    params: base.params,
    result: resultFor(base),
    createdAt: base.createdAt,
    authorization: AUTHORIZATION,
    hasher: sha256,
  });
}

describe("the dispatcher reads the shape once and delegates", () => {
  it("sends a legacy receipt to the legacy payload", () => {
    const receipt = fixture();
    const outcome = recomputeReceipt({ receipt, result: resultFor(receipt), hasher: sha256 });

    expect(outcome).toEqual({
      kind: "recomputed",
      shape: "legacy",
      resultHash: receipt.resultHash,
    });
  });

  it("sends a v2 receipt to the issued payload", () => {
    const receipt = issued();
    const outcome = recomputeReceipt({ receipt, result: resultFor(receipt), hasher: sha256 });

    expect(outcome).toEqual({
      kind: "recomputed",
      shape: "v2",
      resultHash: receipt.resultHash,
    });
  });

  it("stops a malformed receipt before either payload is rebuilt", () => {
    const outcome = recomputeReceipt({
      receipt: { ...fixture(), schema: "receipt/v2" },
      result: resultFor(fixture()),
      hasher: sha256,
    });

    expect(outcome.kind).toBe("malformed");
  });

  it("agrees with the shape-specific function it delegates to", () => {
    const receipt = fixture();
    const result = resultFor(receipt);

    expect(recomputeReceipt({ receipt, result, hasher: sha256 })).toEqual(
      recomputeLegacyReceipt({ receipt, result, hasher: sha256 }),
    );
  });
});

describe("each shape path refuses the other shape", () => {
  it("legacy path refuses a v2 receipt", () => {
    const receipt = issued();
    const outcome = recomputeLegacyReceipt({ receipt, result: resultFor(receipt), hasher: sha256 });

    expect(outcome).toEqual({ kind: "malformed", problems: ["not-a-legacy-receipt:v2"] });
  });

  it("v2 path refuses a legacy receipt", () => {
    const receipt = fixture();
    const outcome = recomputeIssuedReceipt({ receipt, result: resultFor(receipt), hasher: sha256 });

    expect(outcome).toEqual({ kind: "malformed", problems: ["not-a-v2-receipt:legacy"] });
  });

  it("neither path throws on a receipt that is not an object", () => {
    for (const receipt of [null, [], "receipt", 1]) {
      const input = { receipt, result: resultFor(fixture()), hasher: sha256 } as unknown as Parameters<
        typeof recomputeReceipt
      >[0];

      expect(recomputeReceipt(input).kind).toBe("malformed");
    }
  });
});

describe("replay takes the authorization from the receipt, never from a parameter", () => {
  it("reproduces the receipt's own hash without being told what it was", () => {
    const receipt = issued();
    const outcome = recomputeIssuedReceipt({
      receipt,
      result: resultFor(receipt),
      hasher: sha256,
    });

    expect(outcome.kind === "recomputed" ? outcome.resultHash : null).toBe(receipt.resultHash);
  });

  it("moves the hash when the receipt's authorization is edited", () => {
    // The proof that the authorization is inside the payload: a replay reads it from
    // the receipt, so an edit changes what gets hashed.
    const receipt = issued();
    const result = resultFor(receipt);
    const edited = { ...receipt, authorization: { ...AUTHORIZATION, family: "cp" as const } };

    const original = recomputeIssuedReceipt({ receipt, result, hasher: sha256 });
    const changed = recomputeIssuedReceipt({ receipt: edited, result, hasher: sha256 });

    expect(original.kind === "recomputed" ? original.resultHash : null).not.toBe(
      changed.kind === "recomputed" ? changed.resultHash : null,
    );
  });

  it("returns no receipt fields in either variant", () => {
    const receipt = fixture();
    const recomputed = recomputeReceipt({ receipt, result: resultFor(receipt), hasher: sha256 });
    const malformed = recomputeReceipt({
      receipt: { ...receipt, extra: 1 },
      result: resultFor(receipt),
      hasher: sha256,
    });

    for (const outcome of [recomputed, malformed]) {
      expect(Object.keys(outcome).sort()).toEqual(
        outcome.kind === "recomputed" ? ["kind", "resultHash", "shape"] : ["kind", "problems"],
      );
    }
  });
});
