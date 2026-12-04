import { describe, it, expect } from "vitest";

import { newestCandleDay } from "../../../../app/src/pages/result/audit-day.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * Which day the fee audit asks about.
 *
 * ## Why this decision needs its own test
 *
 * The tape endpoint is per-day, so the audit has to name one day, and the choice is
 * a claim: the day the run's own snapshot ends on. Getting it wrong is not a crash —
 * it silently compares the position against a day it never saw, which would look
 * exactly like a valid audit.
 *
 * ## Why the timestamp is read as a bucket start
 *
 * A candle's timestamp labels the **start** of its bucket, so the newest candle in a
 * snapshot fetched on 2026-12-04 is stamped 2026-12-03 and covers that UTC day. The
 * tests below pin the UTC conversion rather than a local-time one, because a local
 * conversion would shift the label by a day for half the world.
 */

function snapshot(candles: Snapshot["series"]["day"]): Snapshot {
  return {
    schemaVersion: "1.0.0",
    network: "solana",
    pool: {
      address: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE",
      name: "SOL / USDC",
      dex: "orca",
      type: "clmm",
      reserveInUsd: "17768458",
      poolCreatedAt: "2026-05-01T00:00:00Z",
      feeTier: null,
    },
    fetchedAt: "2026-12-04T00:00:00Z",
    provenance: [],
    series: { day: candles },
    canonicalHash: "sha256:cf75",
  };
}

describe("newestCandleDay", () => {
  it("returns the UTC day the newest candle opened", () => {
    // 2026-12-03T00:00:00Z, the start of the day the tape covers.
    expect(newestCandleDay(snapshot([[1_796_256_000, 70.4, 71.5, 68.1, 68.7, 1_000]]))).toBe(
      "2026-12-03",
    );
  });

  it("reads the last candle, not the first", () => {
    const day = newestCandleDay(
      snapshot([
        [1_796_169_600, 71, 72, 70, 71, 1_000],
        [1_796_256_000, 70.4, 71.5, 68.1, 68.7, 1_000],
      ]),
    );

    expect(day).toBe("2026-12-03");
  });

  it("converts in UTC rather than local time", () => {
    // 2026-12-03T23:00:00Z is still 2026-12-03 in UTC however far east the reader
    // is, and a local-time conversion would move it to the 4th for half the world.
    expect(newestCandleDay(snapshot([[1_796_338_800, 70, 71, 69, 70, 1_000]]))).toBe("2026-12-03");
  });

  it("returns null for an empty series rather than inventing a day", () => {
    // A pool with no candles has no tape day, and a guessed date would point the
    // audit at a recording that cannot exist.
    expect(newestCandleDay(snapshot([]))).toBeNull();
  });
});
