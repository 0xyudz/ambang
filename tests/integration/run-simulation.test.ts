import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

import { runSimulation, SimulationRefused } from "../../application/run-simulation.js";
import { recomputeReceipt } from "../../application/replay-receipt.js";
import { readSnapshot } from "../../adapters/storage/snapshot-reader.js";
import { sha256 } from "../../adapters/storage/sha256.js";
import { digestWith } from "../../core/hash/digest.js";
import { snapshotHashPayload } from "../../core/hash/snapshot-payload.js";
import { buildFixture, evidenceOf, registryOf } from "../unit/registry/fixture.js";
import type { Fixture } from "../unit/registry/fixture.js";
import type { AmbangConfig } from "../../core/types/config.js";
import type { SimParams } from "../../core/types/sim-params.js";
import type { Snapshot } from "../../core/types/snapshot.js";
import type { RunSimulationDeps } from "../../application/run-simulation.js";

/**
 * The use case is the I/O edge around a pure engine. These tests use the real
 * committed snapshot, so a change in the engine or in the snapshot format shows up here
 * rather than only in a hand-written fixture.
 *
 * ## What Stage C changed, and why the tests changed with it
 *
 * Issuance requires an `Authorization`, and the only thing that can produce one is
 * `classify()`. Before Stage C the use case asked an injected port, so a test could hand
 * it a grant and the success path was reachable without anything being classified. That
 * is the forgery Stage C removed: `runSimulation` now takes `readEvidence` — bytes — and
 * computes the gate itself.
 *
 * So the tests below split the same way the code does:
 *
 * - **No evidence.** `data/registry/` does not exist in this repository (P-1), so the
 *   production read returns `registry: null`, `classify` refuses with R01, and no receipt
 *   is minted. That is the primary behaviour and what the first block asserts.
 * - **Synthetic evidence.** The registry in `tests/unit/registry/fixture.ts` is
 *   asserted `verified-supported` on its own, and it registers the committed Raydium
 *   pool's address. Handing it to `readEvidence` is how the success path is reached
 *   without inventing a claim about the chain: the fixture is synthetic, lives only in
 *   `tests/`, and is never written to `data/`.
 *
 * The distinction matters for the honesty rule. A test that fabricated an authorization
 * would prove the boundary accepts one when handed over — the old, weaker claim. A test
 * that fabricates *evidence* and lets `classify` judge it proves the boundary computes
 * the answer, which is the claim Stage C exists to make.
 */

const DATA_DIR = fileURLToPath(new URL("../../data", import.meta.url));
const CONFIG = JSON.parse(
  readFileSync(new URL("../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const DATE = "2026-12-02";
const NOW = "2026-12-03T00:00:00.000Z";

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

/** What production reads: no registry committed, so `classify` refuses with R01. */
const NO_EVIDENCE = { registry: null, artifacts: {} };

/** The synthetic registry from the rule fixtures, as the evidence for one run. */
function fixtureEvidence(fixture: Fixture = buildFixture()) {
  return { registry: fixture.registry, artifacts: fixture.artifacts };
}

type MutableCandle = [number, number, number, number, number, number];
type MutableSnapshot = Omit<Snapshot, "series" | "canonicalHash" | "pool"> & {
  /** Writable, so a case can change the pool's own type without a cast. */
  pool: { -readonly [K in keyof Snapshot["pool"]]: Snapshot["pool"][K] };
  series: { day: MutableCandle[] };
  canonicalHash: string;
};

function makeDeps(overrides: Partial<RunSimulationDeps> = {}): RunSimulationDeps {
  return {
    readSnapshot: (pool, date) => readSnapshot(DATA_DIR, pool, date),
    hasher: sha256,
    now: () => NOW,
    newId: () => "test-result",
    engineVersion: CONFIG.version,
    config: CONFIG,
    readEvidence: () => fixtureEvidence(),
    ...overrides,
  };
}

function mutableSnapshot(source: Snapshot): MutableSnapshot {
  return JSON.parse(JSON.stringify(source)) as MutableSnapshot;
}

/** Runs the use case and returns the throw, so a refusal can be asserted on its fields. */
async function refusalOf(deps: RunSimulationDeps, params: SimParams = PARAMS): Promise<unknown> {
  return runSimulation(deps, { pool: POOL, date: DATE, params }).catch((caught: unknown) => caught);
}

describe("production refuses every pool, because nothing is classified", () => {
  it("throws a named refusal rather than issuing a receipt", async () => {
    const error = await refusalOf(makeDeps({ readEvidence: () => NO_EVIDENCE }));

    expect(error).toBeInstanceOf(SimulationRefused);
    expect((error as SimulationRefused).rule).toBe("R01");
  });

  it("says which prerequisite is missing, not that the pool is bad", async () => {
    const error = (await refusalOf(makeDeps({ readEvidence: () => NO_EVIDENCE }))) as SimulationRefused;

    expect(error.message).toContain("registry-malformed");
    expect(error.message).toContain("R01");
  });

  it("refuses before simulating, so no unverified number is ever produced", async () => {
    // `widthPct: 999` is rejected by the engine. A refusal that names the registry
    // instead proves the gate ran first.
    const error = (await refusalOf(
      makeDeps({ readEvidence: () => NO_EVIDENCE }),
      { ...PARAMS, widthPct: 999 },
    )) as SimulationRefused;

    expect(error).toBeInstanceOf(SimulationRefused);
    expect(error.message).not.toContain("widthPct");
  });

  it("still refuses after a snapshot that hashes correctly", async () => {
    // The snapshot check passing must not be mistaken for permission to run.
    const error = await refusalOf(makeDeps({ readEvidence: () => NO_EVIDENCE }));

    expect(error).toBeInstanceOf(SimulationRefused);
  });

  it("refuses a registry whose artifact does not match its recorded digest", async () => {
    // A forged registry is refused like any other bad input. The refusal is R15, not a
    // pass, which is what makes "forge the registry" a losing move rather than a
    // substitute for an authorization.
    const fixture = buildFixture();
    evidenceOf(fixture).artifactDigest = `sha256:${"0".repeat(64)}`;

    const error = (await refusalOf(makeDeps({ readEvidence: () => fixtureEvidence(fixture) }))) as SimulationRefused;

    expect(error.rule).toBe("R15");
  });
});

describe("an authorized run produces a v2 receipt", () => {
  it("marks the receipt as v2 and carries the authorization the gate computed", async () => {
    const { receipt } = await runSimulation(makeDeps(), { pool: POOL, date: DATE, params: PARAMS });

    expect(receipt.schema).toBe("receipt/v2");
    expect(receipt.authorization.mechanismId).toBe("raydium:poolstate-clmm");
    expect(receipt.authorization.family).toBe("clmm");
  });

  it("binds the authorization to the registry it classified, by digest", async () => {
    const fixture = buildFixture();
    const { receipt } = await runSimulation(makeDeps({ readEvidence: () => fixtureEvidence(fixture) }), {
      pool: POOL,
      date: DATE,
      params: PARAMS,
    });

    expect(receipt.authorization.registryHash).toBe(digestWith(sha256, registryOf(fixture)));
    expect(receipt.authorization.registryVersion).toBe("0.1.0");
  });

  it("puts the authorization inside the hash, so editing it breaks the receipt", async () => {
    // The claim the whole phase exists to make: the authorization is not a field beside
    // the hash, it is part of it.
    const { receipt, output } = await runSimulation(makeDeps(), {
      pool: POOL,
      date: DATE,
      params: PARAMS,
    });

    const edited = { ...receipt.authorization, mechanismId: "something-else" };
    const replayed = recomputeReceipt({
      receipt: { ...receipt, authorization: edited },
      result: output,
      hasher: sha256,
    });

    expect(replayed.kind).toBe("recomputed");
    expect(replayed.kind === "recomputed" ? replayed.resultHash : null).not.toBe(receipt.resultHash);
  });

  it("moves resultHash with the classification instant, because the authorization is hashed", async () => {
    // Before Stage C this test asserted the opposite: `resultHash` was stable across
    // clocks and only `createdAt` moved. That is no longer true, and it must not be,
    // because Phase 3.12 §7.2 puts the authorization inside `resultHash` and the
    // authorization carries `classifiedAsOf`. Two runs classified at two instants are two
    // different claims — one of them decided freshness at a different moment — so two
    // different hashes is the correct outcome, not a regression.
    //
    // What must still hold is that `createdAt` is *not* in the hash: it is a receipt
    // field, and a receipt whose hash moved because it was written a second later could
    // never be reproduced. The two assertions below are the pair that says so.
    const first = await runSimulation(
      makeDeps({ now: () => NOW, newId: () => "first" }),
      { pool: POOL, date: DATE, params: PARAMS },
    );
    const second = await runSimulation(
      makeDeps({ now: () => "2026-12-04T12:34:56.000Z", newId: () => "second" }),
      { pool: POOL, date: DATE, params: PARAMS },
    );

    expect(second.receipt.authorization.classifiedAsOf).not.toBe(
      first.receipt.authorization.classifiedAsOf,
    );
    expect(second.receipt.resultHash).not.toBe(first.receipt.resultHash);
    expect(second.receipt.createdAt).not.toBe(first.receipt.createdAt);
  });

  it("reproduces its own hash from the instant it recorded, not from today's", async () => {
    // The property that makes the previous test safe: a replay re-decides nothing. It
    // reads `classifiedAsOf` out of the receipt and re-hashes that value, so a receipt
    // issued yesterday still verifies tomorrow.
    const { receipt, output } = await runSimulation(
      makeDeps({ now: () => NOW, newId: () => "replayable" }),
      { pool: POOL, date: DATE, params: PARAMS },
    );

    const replayed = recomputeReceipt({ receipt, result: output, hasher: sha256 });

    expect(replayed.kind).toBe("recomputed");
    expect(replayed.kind === "recomputed" ? replayed.resultHash : null).toBe(receipt.resultHash);
  });

  it("decides freshness at the trusted clock, never at a caller-supplied instant", async () => {
    // H5: an `asOf` the caller chose would let stale evidence authorize a fresh run.
    // The authorization records the instant the decision was made, so the assertion is
    // on the value that reached the receipt.
    const { receipt } = await runSimulation(makeDeps({ now: () => NOW }), {
      pool: POOL,
      date: DATE,
      params: PARAMS,
    });

    expect(receipt.authorization.classifiedAsOf).toBe(NOW);
  });

  it("gives the receipt one id, minted once, so nothing names an id the engine never saw", async () => {
    // A second `newId()` call would make the receipt name an id the simulation never
    // received, which no verifier could reproduce.
    let calls = 0;
    const { receipt } = await runSimulation(
      makeDeps({
        newId: () => {
          calls += 1;
          return `id-${calls}`;
        },
      }),
      { pool: POOL, date: DATE, params: PARAMS },
    );

    expect(calls).toBe(1);
    expect(receipt.resultId).toBe("id-1");
  });
});

describe("the gate compares the request against the classification", () => {
  it("refuses a run asking for a model the classification did not authorize", async () => {
    const error = (await refusalOf(makeDeps(), { ...PARAMS, model: "cp" })) as SimulationRefused;

    expect(error).toBeInstanceOf(SimulationRefused);
    expect(error.message).toContain("requested-model-differs-from-authorized");
  });

  it("refuses an unknown snapshot type instead of falling back to constant product", async () => {
    // The A5 defect: `selectModel` forces `cp` on an unknown pool. R31 refuses it first,
    // so the engine never sees a type it would silently reinterpret.
    const unknown = mutableSnapshot(readSnapshot(DATA_DIR, POOL, DATE));
    unknown.pool = { ...unknown.pool, type: "unknown" };
    unknown.canonicalHash = digestWith(sha256, snapshotHashPayload(unknown));

    const error = (await refusalOf(makeDeps({ readSnapshot: () => unknown }))) as SimulationRefused;

    expect(error.rule).toBe("R31");
  });

  it("refuses a mechanism whose capability says the engine has no model", async () => {
    const fixture = buildFixture();
    (registryOf(fixture).capabilities as Record<string, Record<string, unknown>>)["raydium:poolstate-clmm"]!.modelAvailable = false;

    const error = (await refusalOf(makeDeps({ readEvidence: () => fixtureEvidence(fixture) }))) as SimulationRefused;

    expect(error.rule).toBe("R41");
    expect(error.message).toContain("model-not-implemented");
  });

  it("refuses evidence older than its configured age limit", async () => {
    const error = (await refusalOf(
      makeDeps({ now: () => "2027-06-01T00:00:00.000Z" }),
    )) as SimulationRefused;

    expect(error.rule).toBe("R38");
  });
});

describe("snapshot evidence is never optional", () => {
  it("throws on a tampered canonicalHash before simulating", async () => {
    const tampered = mutableSnapshot(readSnapshot(DATA_DIR, POOL, DATE));
    tampered.canonicalHash = `sha256:${"0".repeat(64)}`;

    // widthPct 999 would be rejected by the engine, so an error naming the snapshot
    // proves the snapshot check ran first.
    const error = await refusalOf(makeDeps({ readSnapshot: () => tampered }), {
      ...PARAMS,
      widthPct: 999,
    });

    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;

    expect(message).toContain("failed its own hash");
    expect(message).toContain(POOL);
    expect(message).toContain(DATE);
    expect(message).not.toContain("widthPct");
  });

  it("refuses a snapshot whose stored hash is empty", async () => {
    const tampered = mutableSnapshot(readSnapshot(DATA_DIR, POOL, DATE));
    tampered.canonicalHash = "";

    await expect(
      runSimulation(makeDeps({ readSnapshot: () => tampered }), {
        pool: POOL,
        date: DATE,
        params: PARAMS,
      }),
    ).rejects.toThrow(/failed its own hash/);
  });

  it("changes resultHash when a candle changes and the hash is repaired", async () => {
    const baseline = await runSimulation(makeDeps(), { pool: POOL, date: DATE, params: PARAMS });

    const tampered = mutableSnapshot(baseline.snapshot);
    const last = tampered.series.day.at(-1)!;
    last[4] = last[4] * 1.2;
    tampered.canonicalHash = digestWith(sha256, snapshotHashPayload(tampered));

    const changed = await runSimulation(makeDeps({ readSnapshot: () => tampered }), {
      pool: POOL,
      date: DATE,
      params: PARAMS,
    });

    expect(changed.receipt.resultHash).not.toBe(baseline.receipt.resultHash);
    expect(changed.output.spot).not.toBe(baseline.output.spot);
  });
});

describe("the receipt carries what a verifier needs", () => {
  it("names the pool and date so the snapshot can be found", async () => {
    const { receipt } = await runSimulation(makeDeps(), { pool: POOL, date: DATE, params: PARAMS });

    expect(receipt.pool).toBe(POOL);
    expect(receipt.date).toBe(DATE);
  });

  it("carries the result hash, not the result itself", async () => {
    const { receipt } = await runSimulation(makeDeps(), { pool: POOL, date: DATE, params: PARAMS });

    // Storing the result would only prove the receipt was not edited after it was
    // written. A verifier must recompute, which is the stronger claim.
    expect(Object.keys(receipt)).not.toContain("result");
    expect(Object.keys(receipt)).not.toContain("series");
  });
});
