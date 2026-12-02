import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

import { runSimulation } from "../../application/run-simulation.js";
import { readSnapshot, snapshotHashPayload } from "../../adapters/storage/snapshot-reader.js";
import { sha256 } from "../../adapters/storage/sha256.js";
import { canonicalize } from "../../core/hash/canonicalize.js";
import { digestWith } from "../../core/hash/digest.js";
import type { AmbangConfig } from "../../core/types/config.js";
import type { SimParams } from "../../core/types/sim-params.js";
import type { Snapshot } from "../../core/types/snapshot.js";
import type { RunSimulationDeps } from "../../application/run-simulation.js";

/**
 * The use case is the I/O edge around a pure engine. These tests use the real
 * committed snapshot, so a change in the engine or in the snapshot format shows
 * up here rather than only in a hand-written fixture.
 *
 * The hash claims are the point: `resultHash` must be reproducible from the
 * receipt's own fields, must not move with the clock, and must change when the
 * data changes.
 */

const DATA_DIR = fileURLToPath(new URL("../../data", import.meta.url));
const CONFIG = JSON.parse(
  readFileSync(new URL("../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const DATE = "2026-12-02";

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

type MutableCandle = [number, number, number, number, number, number];
type MutableSnapshot = Omit<Snapshot, "series" | "canonicalHash"> & {
  series: { day: MutableCandle[] };
  canonicalHash: string;
};

function makeDeps(overrides: Partial<RunSimulationDeps> = {}): RunSimulationDeps {
  return {
    readSnapshot: (pool, date) => readSnapshot(DATA_DIR, pool, date),
    hasher: sha256,
    now: () => "2026-12-03T00:00:00.000Z",
    newId: () => "test-result",
    engineVersion: CONFIG.version,
    config: CONFIG,
    ...overrides,
  };
}

function mutableSnapshot(source: Snapshot): MutableSnapshot {
  return JSON.parse(JSON.stringify(source)) as MutableSnapshot;
}

describe("runSimulation produces a reproducible receipt", () => {
  it("matches a manual recomputation of the hash payload", async () => {
    const { receipt, output, snapshot } = await runSimulation(makeDeps(), {
      pool: POOL,
      date: DATE,
      params: PARAMS,
    });

    const manual = sha256(
      canonicalize({
        engineVersion: CONFIG.version,
        snapshotHash: snapshot.canonicalHash,
        params: PARAMS,
        result: output,
      }),
    );

    expect(receipt.resultHash).toBe(manual);
    expect(receipt.snapshotHash).toBe(snapshot.canonicalHash);
  });

  it("keeps resultHash stable across clocks while createdAt moves", async () => {
    const first = await runSimulation(
      makeDeps({ now: () => "2026-12-03T00:00:00.000Z", newId: () => "first" }),
      { pool: POOL, date: DATE, params: PARAMS },
    );
    const second = await runSimulation(
      makeDeps({ now: () => "2026-12-04T12:34:56.000Z", newId: () => "second" }),
      { pool: POOL, date: DATE, params: PARAMS },
    );

    expect(second.receipt.resultHash).toBe(first.receipt.resultHash);
    expect(second.receipt.createdAt).not.toBe(first.receipt.createdAt);
  });

  it("throws on a tampered canonicalHash before simulating", async () => {
    const tampered = mutableSnapshot(readSnapshot(DATA_DIR, POOL, DATE));
    tampered.canonicalHash = `sha256:${"0".repeat(64)}`;

    // widthPct 999 would be rejected by the engine, so an error naming the
    // snapshot proves the snapshot check ran first.
    const error = await runSimulation(makeDeps({ readSnapshot: () => tampered }), {
      pool: POOL,
      date: DATE,
      params: { ...PARAMS, widthPct: 999 },
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;

    expect(message).toContain("failed its own hash");
    expect(message).toContain(POOL);
    expect(message).toContain(DATE);
    expect(message).not.toContain("widthPct");
  });

  it("changes resultHash when a candle changes and the hash is repaired", async () => {
    const baseline = await runSimulation(makeDeps(), {
      pool: POOL,
      date: DATE,
      params: PARAMS,
    });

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

    // Storing the result would only prove the receipt was not edited after it
    // was written. A verifier must recompute, which is the stronger claim.
    expect(Object.keys(receipt)).not.toContain("result");
    expect(Object.keys(receipt)).not.toContain("series");
  });
});

describe("snapshot evidence is never optional", () => {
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
});
