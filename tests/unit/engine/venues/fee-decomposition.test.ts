import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { simulate } from "../../../../core/engine/simulate.js";
import { decomposeFee, inRangeVolume } from "../../../../core/engine/venues/fee-decomposition.js";
import { readSnapshot } from "../../../../adapters/storage/snapshot-reader.js";
import { shareOfPool } from "../../../../core/engine/fees/share-of-pool.js";
import { typicalTier } from "../../../../core/fee/typical-tier.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { VenueArmFee } from "../../../../core/engine/venues/fee-decomposition.js";

/**
 * The fee difference between two venues, split into three exact factors.
 *
 * ## Why this is an identity and not a model
 *
 * `computeFeeSeries` sums `volume_t * feeTier * share * fractionInRange_t`, and two
 * of those four terms are constant across the window. So the ratio between two arms
 * is *exactly* the product of three ratios — no approximation, no calibration. The
 * tests below assert that the product equals the measured ratio to floating-point
 * precision on the real snapshots, which is a much stronger claim than "close
 * enough" and is what lets the panel print the factors as checkable arithmetic.
 *
 * ## The finding, which is the opposite of the obvious guess
 *
 * A thinner pool gives a position a **larger share**, so the naive expectation is
 * that the thinner venue pays more. Measured at ±10% over 90 days on the committed
 * data, Orca's share is **0.30x** Raydium's and Orca still pays **1.48x** the fee,
 * because it sees **4.08x** the in-range volume at **1.2x** the tier.
 */

const DATA_DIR = fileURLToPath(new URL("../../../../data", import.meta.url));
const CONFIG = JSON.parse(
  readFileSync(new URL("../../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const ORCA = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
const RAYDIUM = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const DATE = "2026-12-04";

function armOf(pool: string, widthPct: number, lookbackDays: number): VenueArmFee {
  const snapshot = readSnapshot(DATA_DIR, pool, DATE);
  const tier =
    snapshot.pool.feeTier?.value ?? typicalTier(snapshot.pool.dex, CONFIG.feeTier)?.value ?? 0.0025;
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
    pool: snapshot.pool,
    candles: snapshot.series.day,
    params,
    config: CONFIG,
    now: snapshot.fetchedAt,
    resultId: "fee-decomposition-test",
  });

  return {
    feeTier: tier,
    share: shareOfPool(output.summary.sizeUsd, Number(snapshot.pool.reserveInUsd)),
    feeMid: output.summary.fee.mid,
    candles: snapshot.series.day.slice(-output.summary.daysSimulated),
    bounds: output.bounds,
  };
}

describe("inRangeVolume", () => {
  it("counts only the volume a position was actually in range for", () => {
    const arm = armOf(ORCA, 10, 30);
    const totalVolume = arm.candles.reduce((acc, candle) => acc + candle[5], 0);
    const earned = inRangeVolume(arm.candles, arm.bounds);

    // At ±10% the position was in range 18.6% of the time, so the earning volume
    // is a small fraction of the raw volume.
    expect(earned).toBeGreaterThan(0);
    expect(earned).toBeLessThan(totalVolume);
  });

  it("is zero for a range the price never entered", () => {
    // A range far above every close earns nothing, and that is a measurement.
    const arm = armOf(ORCA, 1, 30);
    const impossible = { lower: 1_000, upper: 2_000 };

    expect(inRangeVolume(arm.candles, impossible)).toBe(0);
  });
});

describe("decomposeFee on the committed snapshots", () => {
  it("reproduces the measured fee ratio exactly at every width and window", () => {
    // The whole claim. A decomposition that only approximately multiplies out
    // would be a model, and the panel prints it as arithmetic a reader can check.
    for (const lookbackDays of [30, 90, 180]) {
      for (const widthPct of [1, 5, 10, 30]) {
        const decomposition = decomposeFee(
          armOf(ORCA, widthPct, lookbackDays),
          armOf(RAYDIUM, widthPct, lookbackDays),
        );

        expect(decomposition).not.toBeNull();
        const d = decomposition!;
        expect(Math.abs(d.product - d.measured)).toBeLessThan(1e-12);
      }
    }
  });

  it("measures the 90-day ±10% case as the panel will print it", () => {
    const d = decomposeFee(armOf(ORCA, 10, 90), armOf(RAYDIUM, 10, 90))!;

    expect(d.tierFactor).toBeCloseTo(1.2, 6);
    expect(d.shareFactor).toBeCloseTo(0.302388, 6);
    expect(d.volumeFactor).toBeCloseTo(4.083841, 6);
    expect(d.measured).toBeCloseTo(1.481887, 6);
  });

  it("shows the deeper pool winning on fee despite a smaller share", () => {
    // The finding. Orca's share is 0.30x Raydium's — the position is more diluted
    // in the deeper pool — and Orca still earns 1.48x the fee.
    const d = decomposeFee(armOf(ORCA, 10, 90), armOf(RAYDIUM, 10, 90))!;

    expect(d.shareFactor).toBeLessThan(1);
    expect(d.measured).toBeGreaterThan(1);
    expect(d.volumeFactor).toBeGreaterThan(1 / d.shareFactor);
  });

  it("returns null rather than a ratio against zero", () => {
    // A position that earned no fee at one venue cannot be compared by ratio, and
    // `Infinity` on screen would read as a spectacular result.
    const earning = armOf(ORCA, 10, 30);
    const nothing = { ...armOf(RAYDIUM, 10, 30), feeMid: 0 };

    expect(decomposeFee(earning, nothing)).toBeNull();
    expect(decomposeFee(nothing, earning)).toBeNull();
  });

  it("returns null when one venue's range never saw volume", () => {
    const earning = armOf(ORCA, 10, 30);
    const impossible = { ...armOf(RAYDIUM, 10, 30), bounds: { lower: 1_000, upper: 2_000 } };

    expect(decomposeFee(earning, impossible)).toBeNull();
  });

  it("returns null rather than a factor when a share or tier is zero", () => {
    const earning = armOf(ORCA, 10, 30);

    expect(decomposeFee({ ...earning, share: 0 }, earning)).toBeNull();
    expect(decomposeFee(earning, { ...earning, feeTier: 0 })).toBeNull();
  });

  it("is symmetric: the reverse comparison multiplies to the reciprocal", () => {
    const a = armOf(ORCA, 10, 90);
    const b = armOf(RAYDIUM, 10, 90);
    const forward = decomposeFee(a, b)!;
    const backward = decomposeFee(b, a)!;

    expect(forward.measured * backward.measured).toBeCloseTo(1, 12);
    expect(forward.product * backward.product).toBeCloseTo(1, 12);
  });
});
