import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

import { runSimulation } from "../../application/run-simulation.js";
import { verifyResult } from "../../application/verify-result.js";
import { readSnapshot } from "../../adapters/storage/snapshot-reader.js";
import { sha256 } from "../../adapters/storage/sha256.js";
import type { Nota } from "../../application/build-nota.js";
import type { VerifyDeps } from "../../application/verify-result.js";
import type { AmbangConfig } from "../../core/types/config.js";
import type { SimParams } from "../../core/types/sim-params.js";
import type { Snapshot } from "../../core/types/snapshot.js";

/**
 * Verification never trusts the nota. These tests hand it a genuine receipt, a
 * receipt with one hash digit flipped, and a snapshot whose contents no longer
 * match its hash — the three cases a judge is most likely to try.
 *
 * A mismatch is a finding, not an exception: `verifyResult` must return
 * `isMatch: false` with an explanation rather than throw.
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
type MutableSnapshot = Omit<Snapshot, "series"> & { series: { day: MutableCandle[] } };

function verifyDeps(read: (pool: string, date: string) => Snapshot = readSnapshotAt): VerifyDeps {
  return {
    readSnapshot: read,
    hasher: sha256,
    engineVersion: CONFIG.version,
    config: CONFIG,
  };
}

function readSnapshotAt(pool: string, date: string): Snapshot {
  return readSnapshot(DATA_DIR, pool, date);
}

async function genuineNota(): Promise<Nota> {
  const { nota } = await runSimulation(
    {
      readSnapshot: readSnapshotAt,
      hasher: sha256,
      now: () => "2026-12-03T00:00:00.000Z",
      newId: () => "verify-test",
      engineVersion: CONFIG.version,
      config: CONFIG,
    },
    { pool: POOL, date: DATE, params: PARAMS },
  );

  return nota;
}

function flipLastHexDigit(hash: string): string {
  const last = hash.at(-1)!;
  return `${hash.slice(0, -1)}${last === "0" ? "1" : "0"}`;
}

function mutableSnapshot(source: Snapshot): MutableSnapshot {
  return JSON.parse(JSON.stringify(source)) as MutableSnapshot;
}

describe("a genuine nota verifies", () => {
  it("returns isMatch true with no findings", async () => {
    const nota = await genuineNota();
    const result = await verifyResult(verifyDeps(), nota);

    expect(result.isMatch).toBe(true);
    expect(result.notes).toEqual([]);
    expect(result.computedHash).toBe(nota.resultHash);
    expect(result.snapshotOk).toBe(true);
  });

  it("reports the stored and computed hashes separately", async () => {
    const nota = await genuineNota();
    const result = await verifyResult(verifyDeps(), nota);

    expect(result.storedHash).toBe(nota.resultHash);
    expect(result.computedHash).toHaveLength(result.storedHash.length);
  });

  it("refuses a nota produced by a different engine version", async () => {
    const nota = await genuineNota();
    const result = await verifyResult({ ...verifyDeps(), engineVersion: "0.9.0" }, nota);

    // The hash still reproduces; the version claim is what fails. Keeping the
    // two questions separate is the point of reporting computedHash anyway.
    expect(result.computedHash).toBe(nota.resultHash);
    expect(result.isMatch).toBe(false);
    expect(result.notes.join(" ")).toMatch(/engineVersion/);
  });
});

describe("a flipped resultHash is a finding, not a crash", () => {
  it("returns isMatch false and names resultHash", async () => {
    const nota = await genuineNota();
    const tampered: Nota = { ...nota, resultHash: flipLastHexDigit(nota.resultHash) };
    const result = await verifyResult(verifyDeps(), tampered);

    expect(result.isMatch).toBe(false);
    expect(result.storedHash).toBe(tampered.resultHash);
    expect(result.computedHash).toBe(nota.resultHash);
    expect(result.notes.join(" ")).toMatch(/resultHash differs/);
  });
});

describe("a tampered snapshot fails its own hash", () => {
  it("returns snapshotOk false and isMatch false", async () => {
    const nota = await genuineNota();
    const tampered = mutableSnapshot(readSnapshotAt(POOL, DATE));
    tampered.series.day[10]![4] *= 1.5;

    const result = await verifyResult(
      verifyDeps(() => tampered),
      nota,
    );

    expect(result.snapshotOk).toBe(false);
    expect(result.isMatch).toBe(false);
    expect(result.notes.join(" ")).toMatch(/canonicalHash/);
  });

  it("notices when the nota names a different snapshot than the one it reads", async () => {
    const nota = await genuineNota();
    const renamed: Nota = { ...nota, snapshotHash: flipLastHexDigit(nota.snapshotHash) };

    const result = await verifyResult(verifyDeps(), renamed);

    expect(result.isMatch).toBe(false);
    expect(result.notes.join(" ")).toMatch(/snapshotHash/);
  });
});

describe("the committed fixture verifies", () => {
  it("recomputes tests/fixtures/nota-sample.json to the same resultHash", async () => {
    const nota = JSON.parse(
      readFileSync(new URL("../fixtures/nota-sample.json", import.meta.url), "utf8"),
    ) as Nota;

    const result = await verifyResult(verifyDeps(), nota);

    expect(result.isMatch).toBe(true);
    expect(result.computedHash).toBe(nota.resultHash);
  });
});
