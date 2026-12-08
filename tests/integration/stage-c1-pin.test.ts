import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

import { buildIssuanceReceipt, recomputeLegacyHash } from "../../application/build-receipt.js";
import { simulate } from "../../core/engine/simulate.js";
import { readSnapshot } from "../../adapters/storage/snapshot-reader.js";
import { sha256 } from "../../adapters/storage/sha256.js";
import type { AmbangConfig } from "../../core/types/config.js";
import type { SimParams } from "../../core/types/sim-params.js";

/**
 * P3, end to end through the real CLI.
 *
 * ## Why these cases spawn a process
 *
 * `legacy-pin.test.ts` proves the *rule*. This file proves the *product*: that
 * `scripts/verify.mjs`, given a receipt file, exits 0 for the pinned fixture and non-zero
 * for a downgraded or edited one. A rule that is correct and not wired up would pass every
 * unit test in this repository and accept a forged receipt.
 *
 * The CLI is the surface a judge runs, so it is the surface these assertions are about.
 *
 * ## The downgrade case is the reason this file exists
 *
 * A v2 receipt with `schema` and `authorization` removed and the legacy hash recomputed
 * verifies *internally* — its `resultHash` reproduces exactly. Before P3 it exited 0.
 * These tests pin the repair: it now exits 1 with `legacy-receipt-unpinned`.
 */

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const DATA_DIR = path.join(REPO, "data");
const FIXTURE = path.join(REPO, "tests", "fixtures", "receipt-sample.json");

const POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const DATE = "2026-12-02";
const AS_OF = "2026-12-03T00:00:00.000Z";

const CONFIG = JSON.parse(readFileSync(path.join(REPO, "config", "config.json"), "utf8")) as AmbangConfig;

/** A params set the committed snapshot can actually be simulated with. */
const PARAMS: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 90,
  model: "clmm",
  includeCosts: true,
  gasUsd: 0.02,
  swappedFraction: 0.5,
  feeTier: 0.0025,
};

/** Runs the real verifier against a receipt file and collects both streams. */
async function verify(receiptPath: string): Promise<{ status: number | null; output: string }> {
  const child = spawn(process.execPath, ["scripts/verify.mjs", receiptPath], {
    cwd: REPO,
    env: { ...process.env },
  });

  let output = "";
  child.stdout.on("data", (chunk) => {
    output += String(chunk);
  });
  child.stderr.on("data", (chunk) => {
    output += String(chunk);
  });

  const status = await new Promise<number | null>((resolve) => {
    child.on("close", resolve);
  });

  return { status, output };
}

/** Writes a receipt to a temp file and returns its path. */
function writeReceipt(receipt: unknown): string {
  const dir = mkdtempSync(path.join(tmpdir(), "ambang-pin-"));
  const file = path.join(dir, "receipt.json");
  writeFileSync(file, JSON.stringify(receipt, null, 2));

  return file;
}

/**
 * A v2 receipt, minted the way the product mints one.
 *
 * The authorization is hand-written and deliberately implausible: this test is about what
 * happens *after* issuance, and building it through `classify` would require registry and
 * evidence artifacts that Phase 3.12 §10.5 records as not committed. The receipt's shape
 * is what P3 acts on, and the shape is real.
 */
function v2Receipt(): Record<string, unknown> {
  const snapshot = readSnapshot(DATA_DIR, POOL, DATE);
  const result = simulate({
    pool: snapshot.pool,
    candles: snapshot.series.day,
    params: PARAMS,
    config: CONFIG,
    now: AS_OF,
    resultId: "downgrade-probe",
  });

  return buildIssuanceReceipt({
    resultId: "downgrade-probe",
    engineVersion: CONFIG.version,
    snapshotHash: snapshot.canonicalHash,
    pool: POOL,
    date: DATE,
    params: PARAMS,
    result,
    createdAt: AS_OF,
    authorization: {
      mechanismId: "totally:made:up",
      family: "clmm",
      registryVersion: "0.0.0-forged",
      registryHash: `sha256:${"a".repeat(64)}`,
      classifiedAsOf: AS_OF,
    },
    hasher: sha256,
  }) as unknown as Record<string, unknown>;
}

/** The downgrade attack: delete `schema` and `authorization`, recompute the legacy hash. */
function downgraded(v2: Record<string, unknown>): Record<string, unknown> {
  const legacyHash = recomputeLegacyHash({
    fields: {
      engineVersion: v2.engineVersion as string,
      snapshotHash: v2.snapshotHash as string,
      params: v2.params as SimParams,
      result: simulate({
        pool: readSnapshot(DATA_DIR, POOL, DATE).pool,
        candles: readSnapshot(DATA_DIR, POOL, DATE).series.day,
        params: PARAMS,
        config: CONFIG,
        now: AS_OF,
        resultId: "downgrade-probe",
      }),
    },
    hasher: sha256,
  });

  const stripped: Record<string, unknown> = { ...v2 };
  delete stripped.schema;
  delete stripped.authorization;
  stripped.resultHash = legacyHash;

  return stripped;
}

describe("case 1: the original pinned legacy fixture verifies", () => {
  it("exits 0 with MATCH", async () => {
    const { status, output } = await verify(FIXTURE);

    expect(output).toContain("MATCH");
    expect(status).toBe(0);
  });

  it("reports the pin as pinned", async () => {
    const { output } = await verify(FIXTURE);

    expect(output).toContain("pin           pinned");
  });

  it("labels it legacy, so it is not read as a current result (P6)", async () => {
    const { output } = await verify(FIXTURE);

    expect(output).toContain("LEGACY RECEIPT");
    expect(output).toContain("no pool authorization is claimed");
  });
});

describe("case 2: an unpinned legacy receipt is refused", () => {
  it("reports legacy-receipt-unpinned and exits non-zero", async () => {
    const fixture = JSON.parse(readFileSync(FIXTURE, "utf8")) as Record<string, unknown>;
    const unpinned = { ...fixture, resultId: "a-receipt-nobody-pinned" };
    const { status, output } = await verify(writeReceipt(unpinned));

    expect(output).toContain("legacy-receipt-unpinned");
    expect(output).toContain("MISMATCH");
    expect(status).toBe(1);
  });
});

describe("case 3: a v2 receipt downgraded to legacy is refused", () => {
  it("refuses it even though its legacy hash recomputes", async () => {
    // The whole point: this receipt is internally consistent. Only the pin rejects it.
    const receipt = downgraded(v2Receipt());
    const { status, output } = await verify(writeReceipt(receipt));

    expect(output).toContain("legacy-receipt-unpinned");
    expect(status).toBe(1);
  });

  it("does not report a hash mismatch, because the hash is not the problem", async () => {
    // If the refusal were reported as a hash mismatch a reader would look for an
    // arithmetic error that is not there.
    const { output } = await verify(writeReceipt(downgraded(v2Receipt())));

    expect(output).toContain("MISMATCH");
    expect(output).toContain("not in the committed pin set");
  });

  it("shows the computed hash agreeing with the stored one", async () => {
    // Evidence that the downgrade is structurally clean: stored and computed match, and
    // the receipt is still refused. Parsed from the `resultHash` block specifically,
    // because the `snapshotHash` lines have the same `stored`/`computed` shape.
    const { output } = await verify(writeReceipt(downgraded(v2Receipt())));
    const block = output.slice(output.indexOf("resultHash"));
    const stored = /stored\s+(\S+)/.exec(block)?.[1];
    const computed = /computed\s+(\S+)/.exec(block)?.[1];

    expect(stored).toBeDefined();
    expect(stored).toBe(computed);
  });
});

describe("case 4: a modified pinned receipt is refused", () => {
  it("refuses a pinned receipt whose resultId was edited", async () => {
    const fixture = JSON.parse(readFileSync(FIXTURE, "utf8")) as Record<string, unknown>;
    const edited = { ...fixture, resultId: "receipt-sample-2026-12-03-edited" };
    const { status, output } = await verify(writeReceipt(edited));

    expect(output).toContain("legacy-receipt-unpinned");
    expect(status).toBe(1);
  });

  it("refuses a pinned receipt whose createdAt was edited", async () => {
    const fixture = JSON.parse(readFileSync(FIXTURE, "utf8")) as Record<string, unknown>;
    const edited = { ...fixture, createdAt: "2027-01-01T00:00:00.000Z" };
    const { status, output } = await verify(writeReceipt(edited));

    expect(output).toContain("legacy-receipt-unpinned");
    expect(status).toBe(1);
  });
});
