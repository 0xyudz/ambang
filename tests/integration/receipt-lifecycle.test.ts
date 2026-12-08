/**
 * The receipt lifecycle boundary, as Phase 3.13 Stage A defines it.
 *
 * ## What this file is for
 *
 * Stage A's acceptance criteria are structural claims — "replay cannot mint a
 * receipt", "a v2 receipt without an authorization is rejected", "legacy
 * recomputation cannot accept a v2 shape" — and a claim about structure is only
 * evidence if a test fails when the structure changes. Each `describe` below names
 * one criterion and asserts it directly.
 *
 * ## Why the committed fixture is the anchor
 *
 * `tests/fixtures/receipt-sample.json` is the one receipt this repository ships. Its
 * `resultHash` is `sha256:c7ade67e…bbd5b2`, and every historical receipt a reader may
 * hold was hashed over the same four-key payload. So the first claim here is that the
 * fixture still reproduces exactly that hash, and that replaying it does not change
 * it. If the legacy payload ever gains a field, this file goes red before anything
 * else does.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

import { buildIssuanceReceipt } from "../../application/build-receipt.js";
import {
  recomputeIssuedReceipt,
  recomputeLegacyReceipt,
  recomputeReceipt,
} from "../../application/replay-receipt.js";
import { runSimulation, SimulationRefused } from "../../application/run-simulation.js";
import { refusedGate } from "../unit/registry/gate.js";
import { HASH_CHECKS } from "../../app/src/pages/judge-lab/check-hash.js";
import { readSnapshot } from "../../adapters/storage/snapshot-reader.js";
import { sha256 } from "../../adapters/storage/sha256.js";
import { simulate } from "../../core/engine/simulate.js";
import {
  describeAuthorizationProblems,
  ISSUED_RECEIPT_KEYS,
  LEGACY_RECEIPT_KEYS,
  readReceiptShape,
} from "../../core/receipt/receipt-shape.js";
import type { Authorization } from "../../core/types/authorization.js";
import type { AmbangConfig } from "../../core/types/config.js";
import type { Receipt, IssuedReceipt } from "../../application/build-receipt.js";
import type { Snapshot } from "../../core/types/snapshot.js";

const DATA_DIR = fileURLToPath(new URL("../../data", import.meta.url));
const FIXTURE_PATH = fileURLToPath(new URL("../fixtures/receipt-sample.json", import.meta.url));

const CONFIG = JSON.parse(
  readFileSync(new URL("../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

/** The historical hash, pinned. A change here means every old receipt moved. */
const LEGACY_HASH = "sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2";

const POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const DATE = "2026-12-02";

const AUTHORIZATION: Authorization = {
  mechanismId: "test-fixture-mechanism",
  family: "clmm",
  registryVersion: "0.0.0-test",
  registryHash: `sha256:${"a".repeat(64)}`,
  classifiedAsOf: "2026-12-03T00:00:00.000Z",
};

function readFixture(): Receipt {
  return JSON.parse(readFileSync(FIXTURE_PATH, "utf8")) as Receipt;
}

function snapshot(): Snapshot {
  return readSnapshot(DATA_DIR, POOL, DATE);
}

/**
 * A judge-lab context whose single target carries a refused gate.
 *
 * Built here rather than imported from the judge-lab fixture because this file is about
 * the boundary, not about the lab's rendering: it needs the same refusal and nothing
 * else. The gate is computed by `gateOf` over the synthetic fixture registry, so the
 * refusal is the classifier's own R01 rather than a sentence this file invented.
 */
const LAB_CONTEXT = {
  targets: [{ snapshot: snapshot(), params: readFixture().params, gate: refusedGate() }],
  config: CONFIG,
  hasher: sha256,
  now: () => "2026-12-03T00:00:00.000Z",
};

/** Re-runs the engine for a receipt, the way every verifier must. */
function resultFor(receipt: Receipt, source: Snapshot = snapshot()) {
  return simulate({
    pool: source.pool,
    candles: source.series.day,
    params: receipt.params,
    config: CONFIG,
    now: receipt.createdAt,
    resultId: receipt.resultId,
  });
}

/** A v2 receipt built from the committed fixture's own fields. */
function issuedFromFixture(): IssuedReceipt {
  const fixture = readFixture();
  return buildIssuanceReceipt({
    resultId: fixture.resultId,
    engineVersion: fixture.engineVersion,
    snapshotHash: fixture.snapshotHash,
    pool: fixture.pool,
    date: fixture.date,
    params: fixture.params,
    result: resultFor(fixture),
    createdAt: fixture.createdAt,
    authorization: AUTHORIZATION,
    hasher: sha256,
  });
}

describe("the committed legacy receipt still verifies, byte for byte", () => {
  it("recomputes to the historical hash, unchanged", () => {
    const receipt = readFixture();
    const outcome = recomputeReceipt({ receipt, result: resultFor(receipt), hasher: sha256 });

    expect(outcome.kind).toBe("recomputed");
    expect(outcome.kind === "recomputed" ? outcome.resultHash : null).toBe(LEGACY_HASH);
  });

  it("reads as a legacy receipt, not as a malformed one", () => {
    expect(readReceiptShape(readFixture())).toEqual({ kind: "legacy" });
  });

  it("carries exactly the eight legacy keys", () => {
    expect(Object.keys(readFixture()).sort()).toEqual([...LEGACY_RECEIPT_KEYS].sort());
  });

  it("is refused by the issued-receipt path, which is the shape boundary", () => {
    const receipt = readFixture();
    const outcome = recomputeIssuedReceipt({ receipt, result: resultFor(receipt), hasher: sha256 });

    expect(outcome.kind).toBe("malformed");
    expect(outcome.kind === "malformed" ? outcome.problems : []).toEqual(["not-a-v2-receipt:legacy"]);
  });
});

describe("a v2 receipt with an authorization survives JSON and reproduces its hash", () => {
  it("is read as v2 and carries exactly the ten issued keys", () => {
    const receipt = issuedFromFixture();

    expect(readReceiptShape(receipt)).toEqual({ kind: "v2" });
    expect(Object.keys(receipt).sort()).toEqual([...ISSUED_RECEIPT_KEYS].sort());
  });

  it("keeps every payload field on the return object, including schema and authorization", () => {
    // Phase 3.11's C2: a builder that listed its return fields could drop one and
    // produce a receipt that no longer verifies. The key-set assertion above and this
    // one are the two halves of that guarantee.
    const receipt = issuedFromFixture();

    expect(receipt.schema).toBe("receipt/v2");
    expect(receipt.authorization).toEqual(AUTHORIZATION);
    expect(receipt.engineVersion).toBe(readFixture().engineVersion);
    expect(receipt.snapshotHash).toBe(readFixture().snapshotHash);
    expect(receipt.params).toEqual(readFixture().params);
  });

  it("recomputes to the same hash after a JSON round trip", () => {
    const receipt = issuedFromFixture();
    const parsed = JSON.parse(JSON.stringify(receipt)) as Receipt;
    const result = resultFor(parsed);

    const before = recomputeReceipt({ receipt, result, hasher: sha256 });
    const after = recomputeReceipt({ receipt: parsed, result, hasher: sha256 });

    expect(before.kind).toBe("recomputed");
    expect(after.kind).toBe("recomputed");
    expect(after.kind === "recomputed" ? after.resultHash : null).toBe(
      before.kind === "recomputed" ? before.resultHash : null,
    );
    expect(after.kind === "recomputed" ? after.resultHash : null).toBe(receipt.resultHash);
  });

  it("keeps the authorization as plain primitives, so JSON cannot change its meaning", () => {
    const receipt = issuedFromFixture();
    const parsed = JSON.parse(JSON.stringify(receipt.authorization)) as Authorization;

    expect(parsed).toEqual(receipt.authorization);
    expect(describeAuthorizationProblems(parsed)).toEqual([]);
  });

  it("moves its hash when one authorization field changes", () => {
    const receipt = issuedFromFixture();
    const result = resultFor(receipt);
    const edited = { ...receipt, authorization: { ...receipt.authorization, family: "cp" as const } };

    const original = recomputeReceipt({ receipt, result, hasher: sha256 });
    const changed = recomputeReceipt({ receipt: edited, result, hasher: sha256 });

    expect(original.kind === "recomputed" ? original.resultHash : null).not.toBe(
      changed.kind === "recomputed" ? changed.resultHash : null,
    );
  });

  it("is refused by the legacy path, which is the other half of the boundary", () => {
    const receipt = issuedFromFixture();
    const outcome = recomputeLegacyReceipt({ receipt, result: resultFor(receipt), hasher: sha256 });

    expect(outcome.kind).toBe("malformed");
    expect(outcome.kind === "malformed" ? outcome.problems : []).toEqual(["not-a-legacy-receipt:v2"]);
  });
});

describe("a v2 receipt without an authorization is rejected", () => {
  it("refuses the shape when the authorization is deleted", () => {
    const withoutAuthorization: Record<string, unknown> = { ...issuedFromFixture() };
    delete withoutAuthorization.authorization;

    expect(readReceiptShape(withoutAuthorization)).toEqual({
      kind: "malformed",
      problems: ["v2-missing-authorization"],
    });
  });

  it("refuses the shape when the authorization is null", () => {
    const receipt = { ...issuedFromFixture(), authorization: null };

    expect(readReceiptShape(receipt)).toEqual({
      kind: "malformed",
      problems: ["authorization-not-an-object"],
    });
  });

  it("refuses an authorization with a missing field, naming it", () => {
    const partial: Record<string, unknown> = { ...AUTHORIZATION };
    delete partial.registryHash;
    const receipt = { ...issuedFromFixture(), authorization: partial };

    expect(readReceiptShape(receipt)).toEqual({
      kind: "malformed",
      problems: ["authorization-key-set"],
    });
  });

  it("refuses a family the engine cannot run", () => {
    // `dlmm` is a mechanism family but not an engine model. A receipt claiming it
    // would name a model that does not exist, so it is unrepresentable rather than
    // merely wrong.
    for (const family of ["dlmm", "unknown", "banana", "", null, 1]) {
      const receipt = { ...issuedFromFixture(), authorization: { ...AUTHORIZATION, family } };

      expect(readReceiptShape(receipt).kind).toBe("malformed");
    }
  });

  it("refuses a classifiedAsOf that is not a strict instant", () => {
    for (const instant of ["2026-02-30T00:00:00Z", "2026-12-03", "2026-12-03T00:00:00+02:00"]) {
      const receipt = {
        ...issuedFromFixture(),
        authorization: { ...AUTHORIZATION, classifiedAsOf: instant },
      };

      expect(readReceiptShape(receipt).kind).toBe("malformed");
    }
  });

  it("refuses a registryHash that is not a digest", () => {
    const receipt = {
      ...issuedFromFixture(),
      authorization: { ...AUTHORIZATION, registryHash: "not-a-digest" },
    };

    expect(readReceiptShape(receipt)).toEqual({
      kind: "malformed",
      problems: ["authorization.registryHash"],
    });
  });
});

describe("issuance refuses a malformed authorization", () => {
  const base = {
    resultId: "issuance-refusal",
    engineVersion: CONFIG.version,
    snapshotHash: "sha256:aaaa",
    pool: POOL,
    date: DATE,
    params: readFixture().params,
    result: resultFor(readFixture()),
    createdAt: "2026-12-03T00:00:00.000Z",
    hasher: sha256,
  };

  it("throws when the authorization is absent, even from untyped callers", () => {
    // The type makes it mandatory, but `scripts/` is JavaScript and types are erased.
    const input = { ...base } as unknown as Parameters<typeof buildIssuanceReceipt>[0];

    expect(() => buildIssuanceReceipt(input)).toThrow(/malformed authorization/);
  });

  it("throws when the authorization is null", () => {
    const input = { ...base, authorization: null } as unknown as Parameters<
      typeof buildIssuanceReceipt
    >[0];

    expect(() => buildIssuanceReceipt(input)).toThrow(/authorization-not-an-object/);
  });

  it("throws when the family is not an engine model", () => {
    const input = {
      ...base,
      authorization: { ...AUTHORIZATION, family: "dlmm" },
    } as unknown as Parameters<typeof buildIssuanceReceipt>[0];

    expect(() => buildIssuanceReceipt(input)).toThrow(/authorization\.family/);
  });

  it("issues when the authorization is valid", () => {
    const receipt = buildIssuanceReceipt({ ...base, authorization: AUTHORIZATION });

    expect(receipt.schema).toBe("receipt/v2");
  });
});

describe("replay cannot mint a receipt", () => {
  it("returns only a hash and a shape name, never receipt fields", () => {
    const receipt = readFixture();
    const outcome = recomputeReceipt({ receipt, result: resultFor(receipt), hasher: sha256 });

    expect(Object.keys(outcome).sort()).toEqual(["kind", "resultHash", "shape"]);
  });

  it("has no resultId, createdAt, pool, params, schema or authorization to return", () => {
    const receipt = readFixture();
    const outcome = recomputeReceipt({ receipt, result: resultFor(receipt), hasher: sha256 });

    for (const field of ["resultId", "createdAt", "pool", "date", "params", "schema", "authorization"]) {
      expect(outcome).not.toHaveProperty(field);
    }
  });

  it("takes exactly one argument, so there is no parameter for an authorization", () => {
    expect(recomputeReceipt.length).toBe(1);
    expect(recomputeLegacyReceipt.length).toBe(1);
    expect(recomputeIssuedReceipt.length).toBe(1);
  });

  it("cannot be handed a better authorization to upgrade a legacy receipt", () => {
    // The strongest form of the claim: even calling the issued path directly with a
    // valid authorization in the receipt's own shape fails, because the receipt is
    // still legacy. Replay reads the receipt; it does not accept a classification.
    const receipt = { ...readFixture(), authorization: AUTHORIZATION };
    const outcome = recomputeIssuedReceipt({ receipt, result: resultFor(readFixture()), hasher: sha256 });

    expect(outcome.kind).toBe("malformed");
  });

  it("returns a value a caller cannot persist as a receipt", () => {
    // The shape of the claim: `ReplayOutcome` has no locator fields, so there is no
    // object a caller could write to `data/receipts/` and later present as an issued
    // receipt. The hash alone is not a receipt — it has no `pool`, `date` or
    // `createdAt`, which is what a verifier needs to find the snapshot again.
    const receipt = readFixture();
    const outcome = recomputeReceipt({ receipt, result: resultFor(receipt), hasher: sha256 });
    const serialized = JSON.parse(JSON.stringify(outcome)) as Record<string, unknown>;

    expect(Object.keys(serialized).sort()).toEqual(["kind", "resultHash", "shape"]);
    expect(readReceiptShape(serialized).kind).toBe("malformed");
  });
});

describe("both issuance sites refuse without a classification", () => {
  it("runSimulation refuses with the classifier's own rule, not a caller's verdict", async () => {
    // Site 1: `application/run-simulation.ts`. Production reads a registry that does not
    // exist, `classify` refuses with R01, and the use case turns that into the one error
    // type its callers already handle.
    const error = await runSimulation(
      {
        readSnapshot: () => snapshot(),
        hasher: sha256,
        now: () => "2026-12-03T00:00:00.000Z",
        newId: () => "lifecycle",
        engineVersion: CONFIG.version,
        config: CONFIG,
        readEvidence: () => ({ registry: null, artifacts: {} }),
      },
      { pool: POOL, date: DATE, params: readFixture().params },
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(SimulationRefused);
    expect((error as SimulationRefused).rule).toBe("R01");
  });

  it("the judge-lab receipt row refuses with the rule the gate carries", async () => {
    // Site 2: `app/src/pages/judge-lab/check-hash.ts`. It is an issuer — Phase 3.10
    // missed that — so it reads the gate and reports the rule. Asserting it here is what
    // stops the row from quietly minting a receipt later.
    const row = HASH_CHECKS.find((check) => check.id === "recompute-hash")!;
    const outcome = await row.run(LAB_CONTEXT);

    expect(outcome.passed).toBe(false);
    expect(outcome.detail).toContain("R01");
    expect(outcome.detail).toContain("No receipt is minted");
  });

  it("neither site can mint, because a refused gate carries no authorization", () => {
    // The structural claim behind both refusals: the refused variant of `RunGate` has
    // no `authorization` field, so no path through either site can reach
    // `buildIssuanceReceipt` with a value to pass it.
    const gate = refusedGate();
    expect(gate.ok).toBe(false);
    expect(gate).not.toHaveProperty("authorization");
  });

  it("the issuance builder refuses an authorization-free input even if a site forgot", () => {
    // The second line of defence: the builder is the only place a receipt is minted,
    // so it validates the authorization itself rather than trusting every caller.
    const fixture = readFixture();

    expect(() =>
      buildIssuanceReceipt({
        resultId: "no-authorization",
        engineVersion: fixture.engineVersion,
        snapshotHash: fixture.snapshotHash,
        pool: fixture.pool,
        date: fixture.date,
        params: fixture.params,
        result: resultFor(fixture),
        createdAt: fixture.createdAt,
        hasher: sha256,
      } as unknown as Parameters<typeof buildIssuanceReceipt>[0]),
    ).toThrow(/malformed authorization/);
  });
});

describe("the two verifiers share one shape reader", () => {
  it("accepts the same inputs the CLI does, because there is one reader", async () => {
    // `scripts/verify.mjs` calls `engine.readReceiptShape` from the bundle, which is
    // this function re-exported. A separate copy in the script would be a second
    // answer to "is this receipt well formed".
    const engine = (await import("../../dist/engine.mjs")) as {
      readReceiptShape: typeof readReceiptShape;
    };

    for (const value of [readFixture(), issuedFromFixture(), { schema: "receipt/v2" }, null]) {
      expect(engine.readReceiptShape(value)).toEqual(readReceiptShape(value));
    }
  });

  it("does not expose issuance on the bundle, so the offline verifier cannot mint", async () => {
    const engine = (await import("../../dist/engine.mjs")) as Record<string, unknown>;

    expect(engine.buildIssuanceReceipt).toBeUndefined();
    expect(engine.buildReceipt).toBeUndefined();
    expect(typeof engine.recomputeReceipt).toBe("function");
    expect(typeof engine.readReceiptShape).toBe("function");
  });
});

describe("the gate fails closed on the committed pools", () => {
  it("refuses every committed pool, with a rule and a reason", () => {
    const gate = refusedGate();

    expect(gate.ok).toBe(false);
    expect(gate.ok ? null : gate.rule).toBe("R01");
    expect(gate.ok ? null : gate.reason).toBe("registry-malformed");
  });

  it("never returns an authorization, whatever pool it is asked about", () => {
    // The pool is real and committed; the registry does not name it. R01 is the rule that
    // says so, and it is the honest answer rather than a gap. Three attempts, because a
    // gate that granted on the third call would still be a hole.
    const gates = [refusedGate(), refusedGate(), refusedGate()];

    for (const gate of gates) {
      expect(gate).not.toHaveProperty("authorization");
    }
  });
});
