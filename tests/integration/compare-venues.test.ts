import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { compareVenues } from "../../application/compare-venues.js";
import { simulate } from "../../core/engine/simulate.js";
import { readSnapshot } from "../../adapters/storage/snapshot-reader.js";
import { typicalTier } from "../../core/fee/typical-tier.js";
import type { AmbangConfig } from "../../core/types/config.js";
import type { SimParams } from "../../core/types/sim-params.js";
import type { Snapshot } from "../../core/types/snapshot.js";
import type { VenueComparison } from "../../core/types/venue-comparison.js";

/**
 * The venue comparison, run against the three committed snapshots.
 *
 * ## What the committed data can and cannot support
 *
 * Three pools, two pairs. Orca and Raydium both trade SOL/USDC with identical
 * timestamps and entries 0.0048% apart, so they are one position seen by two venues
 * — comparable. PancakeSwap trades USDT/USDC, so it is refused with that reason.
 *
 * A test that only checked the two comparable venues would not notice if the third
 * silently vanished from the list, which is exactly the failure that would make the
 * panel claim a complete comparison it did not do. So the refusal is asserted as
 * hard as the comparison.
 */

const DATA_DIR = fileURLToPath(new URL("../../data", import.meta.url));
const CONFIG = JSON.parse(
  readFileSync(new URL("../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const ORCA = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
const RAYDIUM = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const PANCAKE = "4sC7TFsmHodm4sfFFBcKXKbL1K2V5pav52zAiokufnQy";
const DATE = "2026-12-04";

function catalogue(): readonly Snapshot[] {
  return [ORCA, RAYDIUM, PANCAKE].map((pool) => readSnapshot(DATA_DIR, pool, DATE));
}

function compare(widthPct: number, lookbackDays = 90, referencePool = ORCA): VenueComparison {
  const snapshots = catalogue();
  const reference = snapshots.find((snapshot) => snapshot.pool.address === referencePool)!;
  const tier = typicalTier(reference.pool.dex, CONFIG.feeTier)!.value;
  const params: SimParams = {
    size: 1000,
    widthPct,
    lookbackDays,
    model: "clmm",
    includeCosts: true,
    gasUsd: CONFIG.costs.gasUsd,
    swappedFraction: 0.5,
    feeTier: tier,
  };
  const output = simulate({
    pool: reference.pool,
    candles: reference.series.day,
    params,
    config: CONFIG,
    now: reference.fetchedAt,
    resultId: "compare-venues-test",
  });

  return compareVenues({
    reference: { snapshot: reference, output, params },
    catalogue: snapshots,
    config: CONFIG,
    now: reference.fetchedAt,
  });
}

describe("compareVenues on the committed snapshots", () => {
  it("compares the two venues trading the same pair", () => {
    const comparison = compare(10);

    expect(comparison.comparedCount).toBe(1);
    expect(comparison.reference.kind).toBe("compared");
    expect(comparison.reference.dex).toBe("orca");
  });

  it("refuses the venue trading a different pair, with that reason", () => {
    // The most important assertion in the file. Dropping PancakeSwap would render
    // "1 of 1 compared" and a reader would never learn a third pool existed.
    const comparison = compare(10);
    const refused = comparison.others.find((run) => run.kind === "refused");

    expect(comparison.refusedCount).toBe(1);
    expect(refused?.dex).toBe("pancakeswap-v3-solana");
    expect(refused?.kind === "refused" && refused.reason).toBe("pair-differs");
  });

  it("keeps every catalogue venue in the list, compared or not", () => {
    const comparison = compare(10);

    expect(comparison.others).toHaveLength(2);
    expect(comparison.comparedCount + comparison.refusedCount).toBe(2);
  });

  it("does not include the reference pool among the others", () => {
    // Comparing a pool against itself would produce a 1.00x fee ratio and a
    // zero-difference row that looks like a finding.
    const comparison = compare(10);

    expect(comparison.others.some((run) => run.poolAddress === ORCA)).toBe(false);
  });

  it("measures the 90-day ±10% fee difference as the recorded runs did", () => {
    const comparison = compare(10);
    const other = comparison.others.find((run) => run.kind === "compared");

    expect(comparison.reference.kind === "compared" && comparison.reference.feeMid).toBeCloseTo(752.74, 2);
    expect(other?.kind === "compared" && other.feeMid).toBeCloseTo(507.96, 2);
  });

  it("decomposes the fee ratio into factors that multiply out exactly", () => {
    const comparison = compare(10);
    const d = comparison.decomposition;

    expect(d).not.toBeNull();
    expect(Math.abs(d!.product - d!.measured)).toBeLessThan(1e-12);
  });

  it("gives each venue its own fee tier rather than forcing one on both", () => {
    // Orca charges 0.30% and Raydium 0.25%. Forcing the reference tier on the
    // candidate would erase the largest real difference between the venues and
    // make the tier factor exactly 1.
    const comparison = compare(10);
    const other = comparison.others.find((run) => run.kind === "compared");

    expect(comparison.reference.kind === "compared" && comparison.reference.feeTier).toBe(0.003);
    expect(other?.kind === "compared" && other.feeTier).toBe(0.0025);
    expect(comparison.decomposition?.tierFactor).toBeCloseTo(1.2, 10);
  });

  it("records the snapshot hash on each compared venue, so a reader can find the file", () => {
    const comparison = compare(10);
    const other = comparison.others.find((run) => run.kind === "compared");

    expect(comparison.reference.kind === "compared" && comparison.reference.snapshotHash).toMatch(
      /^sha256:[0-9a-f]{64}$/,
    );
    expect(other?.kind === "compared" && other.snapshotHash).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it("holds at every width the card can ask for", () => {
    // The comparison must not be a special case that only works at one width.
    for (const widthPct of [1, 5, 10, 30]) {
      const comparison = compare(widthPct);

      expect(comparison.comparedCount).toBe(1);
      expect(comparison.decomposition).not.toBeNull();
    }
  });

  it("refuses a window longer than a venue's series rather than dropping it", () => {
    // Raydium carries 218 daily candles and Orca 217. A 218-candle window fits the
    // reference exactly and overruns Orca by one, so Orca must appear as a refusal
    // rather than disappear from the list.
    const comparison = compare(10, 218, RAYDIUM);
    const orca = comparison.others.find((run) => run.poolAddress === ORCA);

    expect(comparison.others).toHaveLength(2);
    expect(orca?.kind === "refused" && orca.reason).toBe("no-run");
    expect(comparison.decomposition).toBeNull();
  });

  it("reports no comparison at all when the catalogue holds only the reference pool", () => {
    // The empty state: a fresh clone with one snapshot. It must say there is
    // nothing to compare, not show an empty table.
    const snapshots = catalogue();
    const reference = snapshots[0]!;
    const params: SimParams = {
      size: 1000,
      widthPct: 10,
      lookbackDays: 90,
      model: "clmm",
      includeCosts: true,
      gasUsd: CONFIG.costs.gasUsd,
      swappedFraction: 0.5,
      feeTier: 0.003,
    };
    const output = simulate({
      pool: reference.pool,
      candles: reference.series.day,
      params,
      config: CONFIG,
      now: reference.fetchedAt,
      resultId: "compare-venues-empty",
    });

    const comparison = compareVenues({
      reference: { snapshot: reference, output, params },
      catalogue: [reference],
      config: CONFIG,
      now: reference.fetchedAt,
    });

    expect(comparison.others).toHaveLength(0);
    expect(comparison.comparedCount).toBe(0);
    expect(comparison.refusedCount).toBe(0);
    expect(comparison.decomposition).toBeNull();
  });
});
