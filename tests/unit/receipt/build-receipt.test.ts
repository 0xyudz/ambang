import { describe, it, expect } from "vitest";

import {
  buildIssuanceReceipt,
  recomputeIssuedHash,
  recomputeLegacyHash,
} from "../../../application/build-receipt.js";
import { ISSUED_RECEIPT_KEYS, LEGACY_RECEIPT_KEYS } from "../../../core/receipt/receipt-shape.js";
import { sha256 } from "../../../core/hash/sha256.js";
import type { Authorization } from "../../../core/types/authorization.js";
import type { SimParams } from "../../../core/types/sim-params.js";
import type { SimulateOutput } from "../../../core/types/simulate-io.js";

/**
 * Issuance, and the two rebuilds that are not issuance.
 *
 * ## Why the receipt key set is asserted exactly
 *
 * Phase 3.11's C2: the previous builder listed its return fields as a literal, so a
 * field added to the payload was silently dropped from the receipt and the receipt
 * became unverifiable rather than merely unauthenticated. The fix takes the fields
 * from the payload, and this file is what proves it: an exact key-set assertion fails
 * the moment a payload key stops being copied.
 *
 * ## Why `result` must not appear on the receipt
 *
 * The receipt carries the hash of the result, not the result. Storing the result and
 * hashing it would only prove the receipt was not edited after it was written;
 * recomputing from the snapshot proves the engine produces the number. The key-set
 * assertion covers this, and it is the reason the builder destructures `result` away
 * rather than spreading the payload.
 */

const PARAMS: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 90,
  model: "clmm",
  includeCosts: true,
  gasUsd: 0.02,
  swappedFraction: 0.5,
  feeTier: 0.003,
};

const RESULT = { engineVersion: "1.0.0", spot: 100 } as unknown as SimulateOutput;

const AUTHORIZATION: Authorization = {
  mechanismId: "raydium-clmm",
  family: "clmm",
  registryVersion: "1.0.0",
  registryHash: `sha256:${"a".repeat(64)}`,
  classifiedAsOf: "2026-12-03T00:00:00.000Z",
};

const INPUT = {
  resultId: "r-1",
  engineVersion: "1.0.0",
  snapshotHash: `sha256:${"b".repeat(64)}`,
  pool: "pool",
  date: "2026-12-02",
  params: PARAMS,
  result: RESULT,
  createdAt: "2026-12-03T00:00:00.000Z",
  authorization: AUTHORIZATION,
  hasher: sha256,
};

describe("buildIssuanceReceipt", () => {
  it("returns exactly the ten issued keys, and no more", () => {
    expect(Object.keys(buildIssuanceReceipt(INPUT)).sort()).toEqual([...ISSUED_RECEIPT_KEYS].sort());
  });

  it("does not carry the result or the series", () => {
    const receipt = buildIssuanceReceipt(INPUT);

    expect(receipt).not.toHaveProperty("result");
    expect(receipt).not.toHaveProperty("series");
  });

  it("keeps the locator fields the hash deliberately excludes", () => {
    const receipt = buildIssuanceReceipt(INPUT);

    expect(receipt.resultId).toBe("r-1");
    expect(receipt.pool).toBe("pool");
    expect(receipt.date).toBe("2026-12-02");
    expect(receipt.createdAt).toBe("2026-12-03T00:00:00.000Z");
  });

  it("stamps the schema marker and the authorization it was given", () => {
    const receipt = buildIssuanceReceipt(INPUT);

    expect(receipt.schema).toBe("receipt/v2");
    expect(receipt.authorization).toEqual(AUTHORIZATION);
  });

  it("hashes the payload with the v2 rebuild, so builder and replay agree", () => {
    const receipt = buildIssuanceReceipt(INPUT);
    const rebuilt = recomputeIssuedHash({
      fields: {
        engineVersion: INPUT.engineVersion,
        snapshotHash: INPUT.snapshotHash,
        params: INPUT.params,
        result: RESULT,
        authorization: AUTHORIZATION,
      },
      hasher: sha256,
    });

    expect(receipt.resultHash).toBe(rebuilt);
  });

  it("does not move its hash when the locator fields change", () => {
    // `resultId` and `createdAt` are minted per run. A hash that moved with them
    // would only prove a receipt was created, not that the engine produced the number.
    const first = buildIssuanceReceipt(INPUT);
    const second = buildIssuanceReceipt({
      ...INPUT,
      resultId: "r-2",
      createdAt: "2027-01-01T00:00:00.000Z",
    });

    expect(second.resultHash).toBe(first.resultHash);
  });

  it("moves its hash when the params change", () => {
    const first = buildIssuanceReceipt(INPUT);
    const second = buildIssuanceReceipt({ ...INPUT, params: { ...PARAMS, widthPct: 20 } });

    expect(second.resultHash).not.toBe(first.resultHash);
  });

  it("refuses an authorization that is absent, null or malformed", () => {
    for (const authorization of [undefined, null, {}, { ...AUTHORIZATION, family: "dlmm" }]) {
      const input = { ...INPUT, authorization } as unknown as typeof INPUT;

      expect(() => buildIssuanceReceipt(input)).toThrow(/malformed authorization/);
    }
  });
});

describe("the legacy rebuild is not issuance", () => {
  it("takes no authorization, so it cannot be handed a fresher classification", () => {
    expect(recomputeLegacyHash.length).toBe(1);
  });

  it("hashes the frozen four-key payload", () => {
    const hash = recomputeLegacyHash({
      fields: {
        engineVersion: INPUT.engineVersion,
        snapshotHash: INPUT.snapshotHash,
        params: PARAMS,
        result: RESULT,
      },
      hasher: sha256,
    });

    expect(hash).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it("produces a different hash from the issued rebuild over the same fields", () => {
    const legacy = recomputeLegacyHash({
      fields: {
        engineVersion: INPUT.engineVersion,
        snapshotHash: INPUT.snapshotHash,
        params: PARAMS,
        result: RESULT,
      },
      hasher: sha256,
    });
    const issued = recomputeIssuedHash({
      fields: {
        engineVersion: INPUT.engineVersion,
        snapshotHash: INPUT.snapshotHash,
        params: PARAMS,
        result: RESULT,
        authorization: AUTHORIZATION,
      },
      hasher: sha256,
    });

    expect(issued).not.toBe(legacy);
  });

  it("has exactly the eight legacy keys' worth of coverage, with no marker", () => {
    // The claim is about what the legacy payload covers. If `schema` ever entered it,
    // every historical receipt would move, so the key set is asserted upstream in
    // `receipt-payload.test.ts` and the count is recorded here for a reader.
    expect(LEGACY_RECEIPT_KEYS).toHaveLength(8);
  });
});
