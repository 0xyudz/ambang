import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildSnapshot, MIN_CANDLES } from "../../application/build-snapshot.js";
import type { ApiClient, ApiResult, QueryParams } from "../../adapters/coingecko/client.js";
import { sha256 } from "../../adapters/storage/sha256.js";
import {
  readSnapshot,
  verifySnapshotHash,
  snapshotHashPayload,
} from "../../adapters/storage/snapshot-reader.js";
import { writeSnapshot, snapshotDate } from "../../adapters/storage/snapshot-writer.js";
import { rebuildIndex, indexPath } from "../../adapters/storage/snapshot-index.js";
import { digestWith } from "../../core/hash/digest.js";
import type { Snapshot } from "../../core/types/snapshot.js";
import type { AmbangConfig } from "../../core/types/config.js";
import { loadConfig } from "../../config/load-config.js";

/**
 * The snapshot pipeline, against the responses recorded in session 7.
 *
 * The stub below is not a mock that answers anything: it replays three specific
 * recorded fixtures and **throws on any request it does not recognise**. A stub
 * that returns a generic success would let a builder that calls the wrong
 * endpoint pass, and the wrong endpoint is exactly the bug the `solana_`-prefixed
 * id caused during fixture recording.
 *
 * Every test writes into a fresh temp directory. `data/` is never touched.
 */

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures");
const POOL = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
const FETCHED_AT = "2026-12-02T14:28:23.106Z";

function fixture<T>(name: string): T {
  return JSON.parse(readFileSync(path.join(FIXTURES, name), "utf8")) as T;
}

const detail = fixture<unknown>("pool-detail-solana.json");
const ohlcv = fixture<{ data: { attributes: { ohlcv_list: readonly (readonly number[])[] } } }>(
  "ohlcv-solana-usdc.json",
);
const ALL_ROWS = ohlcv.data.attributes.ohlcv_list;

type StubOptions = {
  readonly poolStatus?: number;
  readonly rows?: readonly (readonly number[])[];
  readonly pageSize?: number;
};

/**
 * Replays the recorded fixtures. Paging is honoured the way the real API does:
 * rows strictly older than `before_timestamp`, newest first, at most
 * `pageSize` of them.
 */
function stubClient(options: StubOptions = {}): ApiClient {
  const rows = options.rows ?? ALL_ROWS;
  const pageSize = options.pageSize ?? 1000;

  return {
    get<T>(requestPath: string, params?: QueryParams): Promise<ApiResult<T>> {
      if (requestPath.endsWith(`/pools/${POOL}`)) {
        const status = options.poolStatus ?? 200;
        return Promise.resolve(
          status === 200
            ? ({ ok: true, status, data: detail } as ApiResult<T>)
            : ({ ok: false, status, error: "Not Found" } as ApiResult<T>),
        );
      }

      if (requestPath.endsWith(`/pools/${POOL}/ohlcv/day`)) {
        const before = Number(params?.before_timestamp ?? Number.MAX_SAFE_INTEGER);
        const page = rows.filter((row) => (row[0] ?? Number.NEGATIVE_INFINITY) <= before).slice(0, pageSize);
        return Promise.resolve({
          ok: true,
          status: 200,
          data: { data: { attributes: { ohlcv_list: page } } },
        } as ApiResult<T>);
      }

      throw new Error(
        `stubClient: unexpected request ${requestPath} ${JSON.stringify(params)}. ` +
          "No fixture was recorded for it.",
      );
    },
  };
}

const config: AmbangConfig = loadConfig();

function deps(client: ApiClient, targetDays = 90) {
  return { client, config, hasher: sha256, now: () => FETCHED_AT, targetDays };
}

let dataDir: string;

beforeEach(() => {
  dataDir = mkdtempSync(path.join(tmpdir(), "ambang-snapshot-"));
});

afterEach(() => {
  rmSync(dataDir, { recursive: true, force: true });
});

describe("buildSnapshot against recorded fixtures", () => {
  it("builds a snapshot with the expected candle count", async () => {
    // 90 days back from 2026-12-02 lands on 2026-09-03. The fixture holds 91
    // daily rows from that date through 2026-12-02, and the last one is the day
    // in progress, so 90 closed days remain.
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    expect(snapshot.series.day).toHaveLength(90);
  });

  it("trims the series to the requested window", async () => {
    const snapshot = await buildSnapshot(deps(stubClient(), 30), POOL);
    // 30 closed days: 2026-11-02 .. 2026-12-01. The 2026-12-02 row is the day
    // in progress and is dropped, so 31 calendar days yield 30 candles.
    expect(snapshot.series.day).toHaveLength(30);

    const oldest = snapshot.series.day[0]![0];
    expect(oldest).toBe(Date.parse("2026-11-02T00:00:00.000Z") / 1000);
  });

  it("drops the day in progress, whose volume is still accumulating", async () => {
    // G1 measured that including the partial candle moved the volume ratio from
    // 1.0340 to 0.3590 on this very pool. A day that is still filling is not a
    // day, and the engine would divide by it.
    const snapshot = await buildSnapshot(deps(stubClient(), 90), POOL);
    const newest = snapshot.series.day.at(-1)!;
    const newestDate = new Date(newest[0] * 1000).toISOString();

    expect(newestDate).toBe("2026-12-01T00:00:00.000Z");
    expect(newest[0]).toBeLessThan(Date.parse(FETCHED_AT) / 1000);
  });

  it("is stable across two fetches on the same day, so the cron can be re-run", async () => {
    const first = await buildSnapshot(deps(stubClient(), 90), POOL);
    const later = {
      ...deps(stubClient(), 90),
      now: () => "2026-12-02T23:59:00.000Z",
    };
    const second = await buildSnapshot(later, POOL);

    // Same series, because the window is day-aligned and the partial day is
    // gone. Only `fetchedAt` and the hash differ, which is the honest answer.
    expect(second.series.day).toEqual(first.series.day);
    expect(second.canonicalHash).not.toBe(first.canonicalHash);
  });

  it("keeps candles oldest first", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    const timestamps = snapshot.series.day.map((candle) => candle[0]);
    expect(timestamps).toEqual([...timestamps].sort((left, right) => left - right));
  });

  it("records one provenance entry per API call", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    // Two calls: the pool detail, then one OHLCV page. The detail call is
    // recorded too — a snapshot that omits where the pool metadata came from
    // cannot be reproduced.
    expect(snapshot.provenance).toHaveLength(2);
    expect(snapshot.provenance[0]!.path).toBe(`/onchain/networks/solana/pools/${POOL}`);
    expect(snapshot.provenance[1]!.path).toBe(`/onchain/networks/solana/pools/${POOL}/ohlcv/day`);
    expect(snapshot.provenance[0]!.status).toBe(200);
  });

  it("records every page when the series needs several requests", async () => {
    const snapshot = await buildSnapshot(deps(stubClient({ pageSize: 40 }), 90), POOL);
    // 91 rows at 40 per page needs three pages, plus the detail call.
    expect(snapshot.provenance).toHaveLength(4);
    expect(snapshot.series.day).toHaveLength(90);
  });

  it("takes pool metadata from the recorded response, not from the caller", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    expect(snapshot.pool.address).toBe(POOL);
    expect(snapshot.pool.name).toBe("SOL / USDC");
    expect(snapshot.pool.dex).toBe("orca");
    expect(snapshot.pool.type).toBe("clmm");
    // G2: the recorded detail response has pool_fee_percentage null, so the
    // fee comes from the DEX default and says so.
    expect(snapshot.pool.feeTier).toEqual({ value: 0.003, source: "dex-default" });
  });

  it("keeps reserve_in_usd as a string", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    // The detail endpoint and the list endpoint disagree on TVL for the same
    // pool ($19,005,927.1571 vs $19,015,836.7428). The detail response is the
    // one the snapshot records, because that is the request it actually made.
    expect(snapshot.pool.reserveInUsd).toBe("19005927.1571");
    expect(typeof snapshot.pool.reserveInUsd).toBe("string");
  });
});

describe("the hash", () => {
  it("verifies a freshly built snapshot", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    expect(verifySnapshotHash(snapshot, sha256)).toBe(true);
  });

  it("is the hash of everything except canonicalHash", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    const payload = snapshotHashPayload(snapshot);
    expect(payload).not.toHaveProperty("canonicalHash");
    expect(digestWith(sha256, payload)).toBe(snapshot.canonicalHash);
  });

  it("fails when one candle value is mutated", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    const [first, ...rest] = snapshot.series.day;
    const mutated: Snapshot = {
      ...snapshot,
      series: { day: [[first![0], first![1], first![2], first![3], 99_999, first![5]], ...rest] },
    };
    expect(verifySnapshotHash(mutated, sha256)).toBe(false);
  });

  it("fails when fetchedAt is mutated, because the clock is part of the claim", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    const mutated: Snapshot = { ...snapshot, fetchedAt: "2026-12-03T00:00:00.000Z" };
    expect(verifySnapshotHash(mutated, sha256)).toBe(false);
  });

  it("still verifies after canonicalHash is re-attached manually", async () => {
    // The reader must strip the field before recomputing. If it hashed the whole
    // object instead, re-attaching a hash could never verify.
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    const { canonicalHash, ...payload } = snapshot;
    const recomputed = digestWith(sha256, payload);
    expect(recomputed).toBe(canonicalHash);
    expect(verifySnapshotHash({ ...payload, canonicalHash: recomputed }, sha256)).toBe(true);
  });

  it("rejects a snapshot whose stored hash was replaced", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    expect(verifySnapshotHash({ ...snapshot, canonicalHash: "sha256:00" }, sha256)).toBe(false);
  });

  it("rejects a snapshot with no stored hash rather than crashing", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    const withoutHash = { ...snapshot, canonicalHash: "" };
    expect(verifySnapshotHash(withoutHash, sha256)).toBe(false);
  });
});

describe("buildSnapshot refuses what it cannot measure", () => {
  it("throws when there are fewer than 30 candles", async () => {
    // Slice one extra row so that dropping the partial day still leaves 29.
    const short = ALL_ROWS.slice(0, MIN_CANDLES);
    await expect(buildSnapshot(deps(stubClient({ rows: short }), 90), POOL)).rejects.toThrow(
      new RegExp(`only ${MIN_CANDLES - 1} candles`),
    );
  });

  it("accepts exactly 30 closed candles", async () => {
    const exact = ALL_ROWS.slice(0, MIN_CANDLES + 1);
    const snapshot = await buildSnapshot(deps(stubClient({ rows: exact }), 90), POOL);
    expect(snapshot.series.day).toHaveLength(MIN_CANDLES);
  });

  it("throws with the address when the pool 404s", async () => {
    await expect(buildSnapshot(deps(stubClient({ poolStatus: 404 })), POOL)).rejects.toThrow(POOL);
  });

  it("rejects a non-integer targetDays", async () => {
    await expect(buildSnapshot(deps(stubClient(), 1.5), POOL)).rejects.toThrow(/targetDays/);
  });
});

describe("writing and reading back", () => {
  it("round-trips through disk with the hash intact", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    const filePath = writeSnapshot(dataDir, snapshot);

    const loaded = readSnapshot(dataDir, POOL, snapshotDate(snapshot.fetchedAt));
    expect(loaded).toEqual(snapshot);
    expect(verifySnapshotHash(loaded, sha256)).toBe(true);
    expect(filePath).toBe(path.join(dataDir, "snapshots", POOL, "2026-12-02.json"));
  });

  it("writes indented JSON with a trailing newline", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    const filePath = writeSnapshot(dataDir, snapshot);
    const text = readFileSync(filePath, "utf8");
    expect(text.endsWith("\n")).toBe(true);
    expect(text).toContain('\n  "schemaVersion": "1.0.0"');
  });

  it("leaves no .tmp file behind", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    const filePath = writeSnapshot(dataDir, snapshot);
    expect(existsSync(`${filePath}.tmp`)).toBe(false);
  });

  it("rewrites an identical snapshot without complaint", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    writeSnapshot(dataDir, snapshot);
    expect(() => writeSnapshot(dataDir, snapshot)).not.toThrow();
  });

  it("refuses to overwrite a different snapshot for the same day", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    writeSnapshot(dataDir, snapshot);
    const other = { ...snapshot, canonicalHash: "sha256:different" };
    expect(() => writeSnapshot(dataDir, other)).toThrow(/refusing to overwrite/i);
  });

  it("overwrites when force is passed", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    writeSnapshot(dataDir, snapshot);
    const other = { ...snapshot, canonicalHash: "sha256:different" };
    expect(() => writeSnapshot(dataDir, other, true)).not.toThrow();
  });

  it("reports a tampered file as unverified rather than throwing", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    const filePath = writeSnapshot(dataDir, snapshot);

    const tampered = JSON.parse(readFileSync(filePath, "utf8")) as Snapshot;
    const [first, ...rest] = tampered.series.day;
    const edited: Snapshot = {
      ...tampered,
      series: { day: [[first![0], first![1], 1_000_000, first![3], first![4], first![5]], ...rest] },
    };
    writeFileSync(filePath, JSON.stringify(edited, null, 2), "utf8");

    const loaded = readSnapshot(dataDir, POOL, "2026-12-02");
    expect(verifySnapshotHash(loaded, sha256)).toBe(false);
  });

  it("throws naming the file when the snapshot is not JSON", () => {
    const filePath = writeSnapshot(dataDir, {
      ...buildStubSnapshot(),
      canonicalHash: "sha256:00",
    });
    writeFileSync(filePath, "{ not json", "utf8");
    expect(() => readSnapshot(dataDir, POOL, "2026-12-02")).toThrow(/not valid JSON/);
  });

  it("throws when the snapshot is missing", () => {
    expect(() => readSnapshot(dataDir, POOL, "2026-12-02")).toThrow(/cannot read/);
  });
});

/** A minimal well-formed snapshot, for cases that only need a file on disk. */
function buildStubSnapshot(): Snapshot {
  const payload = {
    schemaVersion: "1.0.0",
    network: "solana" as const,
    pool: {
      address: POOL,
      name: "SOL / USDC",
      dex: "orca",
      type: "clmm" as const,
      reserveInUsd: "19015836.7428",
      poolCreatedAt: "2026-05-01T00:00:06Z",
      feeTier: { value: 0.003, source: "dex-default" as const },
    },
    fetchedAt: FETCHED_AT,
    provenance: [],
    series: { day: [[1_790_000_000, 1, 1, 1, 1, 1] as const] },
  };
  return { ...payload, canonicalHash: digestWith(sha256, payload) };
}

describe("the index", () => {
  it("lists one row per snapshot, sorted by pool then date", async () => {
    const first = await buildSnapshot(deps(stubClient()), POOL);
    writeSnapshot(dataDir, first);
    writeSnapshot(dataDir, { ...first, fetchedAt: "2026-12-01T00:00:00.000Z" });

    const entries = rebuildIndex(dataDir);
    expect(entries).toHaveLength(2);
    expect(entries.map((entry) => entry.date)).toEqual(["2026-12-01", "2026-12-02"]);
    expect(entries[0]!.pool).toBe(POOL);
  });

  it("records the series bounds the UI needs", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    writeSnapshot(dataDir, snapshot);
    const [entry] = rebuildIndex(dataDir);

    expect(entry!.candles).toBe(90);
    expect(entry!.firstTs).toBe(snapshot.series.day[0]![0]);
    expect(entry!.lastTs).toBe(snapshot.series.day.at(-1)![0]);
    expect(entry!.canonicalHash).toBe(snapshot.canonicalHash);
    expect(entry!.name).toBe("SOL / USDC");
    expect(entry!.dex).toBe("orca");
  });

  it("writes an empty index when nothing has been recorded", () => {
    expect(rebuildIndex(dataDir)).toEqual([]);
    expect(JSON.parse(readFileSync(indexPath(dataDir), "utf8"))).toEqual([]);
  });

  it("drops an entry whose snapshot file was deleted", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    writeSnapshot(dataDir, snapshot);
    expect(rebuildIndex(dataDir)).toHaveLength(1);

    rmSync(path.join(dataDir, "snapshots"), { recursive: true, force: true });
    expect(rebuildIndex(dataDir)).toHaveLength(0);
  });

  it("throws naming a corrupt snapshot instead of silently skipping it", async () => {
    const filePath = writeSnapshot(dataDir, buildStubSnapshot());
    writeFileSync(filePath, "{}", "utf8");
    expect(() => rebuildIndex(dataDir)).toThrow(/not a usable snapshot/);
  });

  it("ignores non-JSON files in a pool directory", async () => {
    const snapshot = await buildSnapshot(deps(stubClient()), POOL);
    writeSnapshot(dataDir, snapshot);
    writeFileSync(path.join(dataDir, "snapshots", POOL, "notes.txt"), "ignore me", "utf8");
    expect(readdirSync(path.join(dataDir, "snapshots", POOL))).toContain("notes.txt");
    expect(rebuildIndex(dataDir)).toHaveLength(1);
  });
});
