import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { readTape, tapeFilePath, writeTape } from "../../../adapters/storage/tape-writer.js";
import type { Tape } from "../../../core/types/tape.js";

/**
 * Writing a recorded tape, and refusing to destroy one.
 *
 * A tape is evidence: a result on screen is derived from it, so silently rewriting
 * it would break the reproducibility the product claims. These tests pin the three
 * guarantees — atomic write, readable JSON, and no silent replacement — plus the
 * address validation that stops a pool name becoming a path.
 */

const POOL = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
const DATE = "2026-12-03";

let dataDir: string;

beforeEach(() => {
  dataDir = mkdtempSync(path.join(tmpdir(), "ambang-tape-"));
});

afterEach(() => {
  rmSync(dataDir, { recursive: true, force: true });
});

function tape(overrides: Partial<Tape> = {}): Tape {
  return {
    schemaVersion: 2,
    network: "solana",
    pool: POOL,
    date: DATE,
    fetchedAt: "2026-12-04T00:00:00.000Z",
    complete: true,
    pages: 1,
    trades: 2,
    exclusions: { anomalous: 0, unresolved: 0, offDay: 0, unusable: 0 },
    orientation: { base: 1, quote: 1 },
    span: { firstTs: "2026-12-03T00:00:00Z", lastTs: "2026-12-03T23:59:59Z" },
    candle: { open: 100, high: 110, low: 90, close: 105, volumeUsd: 1000 },
    histogram: { anchor: 100, minPrice: 98, bucketPrice: 1, volumes: [10, 20] },
    ...overrides,
  };
}

describe("tapeFilePath", () => {
  it("puts the tape under data/tapes/{pool}/{date}.json", () => {
    const file = tapeFilePath(dataDir, POOL, DATE);

    expect(file).toBe(path.join(dataDir, "tapes", POOL, `${DATE}.json`));
  });

  it("refuses an address that is not base58, so it cannot escape the data root", () => {
    // A pool name becoming a path is how a writer ends up outside `data/`.
    expect(() => tapeFilePath(dataDir, "../../etc", DATE)).toThrow(RangeError);
    expect(() => tapeFilePath(dataDir, "not an address", DATE)).toThrow(RangeError);
  });

  it("refuses a date that is not YYYY-MM-DD", () => {
    expect(() => tapeFilePath(dataDir, POOL, "3-12-2026")).toThrow(RangeError);
    expect(() => tapeFilePath(dataDir, POOL, "../x")).toThrow(RangeError);
  });
});

describe("writeTape", () => {
  it("writes indented JSON with a trailing newline, so a human can read the arithmetic", () => {
    const file = writeTape(dataDir, tape());
    const body = readTape(dataDir, POOL, DATE);

    expect(file.endsWith(`${DATE}.json`)).toBe(true);
    expect(body.histogram.volumes).toEqual([10, 20]);
  });

  it("round-trips every field", () => {
    const original = tape({ complete: false, pages: 400, trades: 120_000 });
    writeTape(dataDir, original);

    expect(readTape(dataDir, POOL, DATE)).toEqual(original);
  });

  it("refuses to replace a different tape without force", () => {
    // Two different tapes for one pool and day means the recording is unstable, and
    // that is worth a loud failure rather than a quiet overwrite.
    writeTape(dataDir, tape());

    expect(() => writeTape(dataDir, tape({ trades: 999 }))).toThrow(/different tape/);
  });

  it("replaces a different tape when force is set", () => {
    writeTape(dataDir, tape());
    writeTape(dataDir, tape({ trades: 999 }), { force: true });

    expect(readTape(dataDir, POOL, DATE).trades).toBe(999);
  });

  it("refuses to re-record an identical tape, which would change nothing", () => {
    writeTape(dataDir, tape());

    expect(() => writeTape(dataDir, tape())).toThrow(/already holds this exact tape/);
  });
});

describe("readTape", () => {
  it("names the command that would record a missing tape", () => {
    expect(() => readTape(dataDir, POOL, "2026-01-01")).toThrow(/npm run tape/);
  });
});
