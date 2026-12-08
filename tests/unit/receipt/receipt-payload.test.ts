import { describe, it, expect } from "vitest";

import {
  issuedPayload,
  legacyPayload,
} from "../../../core/receipt/receipt-payload.js";
import { RECEIPT_SCHEMA_V2 } from "../../../core/receipt/receipt-shape.js";
import { sha256 } from "../../../core/hash/sha256.js";
import { canonicalize } from "../../../core/hash/canonicalize.js";
import type { Authorization } from "../../../core/types/authorization.js";
import type { SimParams } from "../../../core/types/sim-params.js";
import type { SimulateOutput } from "../../../core/types/simulate-io.js";

/**
 * Two payloads, two literals, no flag.
 *
 * ## Why the legacy payload must not gain a field
 *
 * The committed fixture was hashed over exactly `{engineVersion, snapshotHash,
 * params, result}`. Adding one key to this object would move every historical receipt
 * from `MATCH` to `MISMATCH` — not because anything became wrong, but because the
 * question changed. So the key set is asserted exactly, not just "contains".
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

const RESULT = { engineVersion: "1.0.0", resultId: "r-1" } as unknown as SimulateOutput;

const AUTHORIZATION: Authorization = {
  mechanismId: "raydium-clmm",
  family: "clmm",
  registryVersion: "1.0.0",
  registryHash: `sha256:${"a".repeat(64)}`,
  classifiedAsOf: "2026-12-03T00:00:00.000Z",
};

const FIELDS = {
  engineVersion: "1.0.0",
  snapshotHash: `sha256:${"b".repeat(64)}`,
  params: PARAMS,
  result: RESULT,
};

describe("the legacy payload", () => {
  it("is exactly the four frozen keys", () => {
    expect(Object.keys(legacyPayload(FIELDS)).sort()).toEqual([
      "engineVersion",
      "params",
      "result",
      "snapshotHash",
    ]);
  });

  it("carries no schema marker and no authorization", () => {
    const payload = legacyPayload(FIELDS);

    expect(payload).not.toHaveProperty("schema");
    expect(payload).not.toHaveProperty("authorization");
  });

  it("copies only the four fields it names, dropping anything else passed in", () => {
    const payload = legacyPayload({
      ...FIELDS,
      schema: RECEIPT_SCHEMA_V2,
      authorization: AUTHORIZATION,
    } as typeof FIELDS);

    expect(payload).not.toHaveProperty("schema");
    expect(payload).not.toHaveProperty("authorization");
  });
});

describe("the issued payload", () => {
  it("is the legacy four plus schema and authorization", () => {
    expect(Object.keys(issuedPayload({ ...FIELDS, authorization: AUTHORIZATION })).sort()).toEqual([
      "authorization",
      "engineVersion",
      "params",
      "result",
      "schema",
      "snapshotHash",
    ]);
  });

  it("writes the schema marker itself, so a caller cannot disagree with the function", () => {
    // The input type has no `schema` field at all. This test pins the value the
    // function chooses, which is the only place the marker is decided.
    const payload = issuedPayload({ ...FIELDS, authorization: AUTHORIZATION });

    expect(payload.schema).toBe("receipt/v2");
  });

  it("carries the authorization it was given, unchanged", () => {
    const payload = issuedPayload({ ...FIELDS, authorization: AUTHORIZATION });

    expect(payload.authorization).toEqual(AUTHORIZATION);
  });

  it("hashes differently from the legacy payload over the same fields", () => {
    // If the two payloads hashed the same, the marker would be decorative and a v2
    // receipt would verify under the legacy contract.
    const legacy = sha256(canonicalize(legacyPayload(FIELDS)));
    const issued = sha256(canonicalize(issuedPayload({ ...FIELDS, authorization: AUTHORIZATION })));

    expect(issued).not.toBe(legacy);
  });

  it("moves the hash when only the authorization changes", () => {
    const first = sha256(canonicalize(issuedPayload({ ...FIELDS, authorization: AUTHORIZATION })));
    const second = sha256(
      canonicalize(
        issuedPayload({ ...FIELDS, authorization: { ...AUTHORIZATION, mechanismId: "other" } }),
      ),
    );

    expect(second).not.toBe(first);
  });
});
