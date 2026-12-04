import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { diagnosePosition } from "../../application/diagnose-position.js";
import { simulate } from "../../core/engine/simulate.js";
import { readSnapshot } from "../../adapters/storage/snapshot-reader.js";
import { typicalTier } from "../../core/fee/typical-tier.js";
import type { AmbangConfig } from "../../core/types/config.js";
import type { SimParams } from "../../core/types/sim-params.js";
import type { Snapshot } from "../../core/types/snapshot.js";
import type { PositionDiagnosis } from "../../core/types/diagnosis.js";

/**
 * The diagnosis, run against the three committed snapshots.
 *
 * ## Why the numbers are literals
 *
 * The product's claim is that a result is reproducible from a committed file. The
 * redundancy finding is a claim about the shipped scorers, so it is asserted against
 * the real engine on the real data: if either scale is reweighted the pair stops
 * matching and this test fails, which is exactly the change that would make the
 * panel's headline sentence untrue.
 *
 * ## What the committed data shows
 *
 * On every pool and every window at size $1,000, `feeCoversCost` scores full marks,
 * so the pair is always redundant and 15 points are always the second view. The
 * width sweep is monotone on every case and plateaus once every close is in range.
 */

const DATA_DIR = fileURLToPath(new URL("../../data", import.meta.url));
const CONFIG = JSON.parse(
  readFileSync(new URL("../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const ORCA = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
const RAYDIUM = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const PANCAKE = "4sC7TFsmHodm4sfFFBcKXKbL1K2V5pav52zAiokufnQy";
const DATE = "2026-12-04";

function diagnose(pool: string, widthPct: number, lookbackDays = 30): PositionDiagnosis {
  const snapshot: Snapshot = readSnapshot(DATA_DIR, pool, DATE);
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
    resultId: "diagnose-position-test",
  });

  return diagnosePosition({
    output,
    candles: snapshot.series.day.slice(-output.summary.daysSimulated),
    config: CONFIG,
  });
}

describe("the score audit on the committed snapshots", () => {
  it("finds the two cost components redundant at every width", () => {
    // The claim is about the scorers, not about one position, so it has to hold
    // wherever the fee covers the costs.
    for (const widthPct of [1, 5, 10, 30]) {
      const diagnosis = diagnose(ORCA, widthPct);

      expect(diagnosis.audit.redundantPairs).toHaveLength(1);
      expect(diagnosis.audit.redundantPoints).toBe(15);
      expect(diagnosis.audit.independentPoints).toBe(85);
    }
  });

  it("finds it on every pool, not only on the one the panel opened with", () => {
    for (const pool of [ORCA, RAYDIUM, PANCAKE]) {
      expect(diagnose(pool, 10).audit.redundantPairs).toHaveLength(1);
    }
  });

  it("reports feeCoversCost as saturated at size $1,000", () => {
    // Measured in 360 of 360 runs at this size. It is a constant, so it cannot
    // separate two ranges — which is what the panel says.
    const diagnosis = diagnose(ORCA, 10);

    expect(diagnosis.audit.saturated.map((component) => component.id)).toContain("feeCoversCost");
  });

  it("reports the measured Orca fee/costs ratio", () => {
    // fee 752.74 over costs 10.385 at ±10% over 90 days.
    const diagnosis = diagnose(ORCA, 10, 90);
    const pair = diagnosis.audit.redundantPairs[0];

    expect(pair?.ratio).toBeCloseTo(752.7417 / 10.3851, 3);
  });

  it("leaves the published total untouched", () => {
    // The audit is a statement about the score, so it must carry the same number.
    const snapshot = readSnapshot(DATA_DIR, ORCA, DATE);
    const tier = typicalTier(snapshot.pool.dex, CONFIG.feeTier)!.value;
    const params: SimParams = {
      size: 1000,
      widthPct: 10,
      lookbackDays: 90,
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
      resultId: "diagnose-total",
    });

    const diagnosis = diagnosePosition({
      output,
      candles: snapshot.series.day.slice(-output.summary.daysSimulated),
      config: CONFIG,
    });

    expect(diagnosis.audit.total).toBe(output.health.total);
    expect(diagnosis.audit.max).toBe(output.health.max);
  });
});

describe("the width sweep on the committed snapshots", () => {
  it("is monotone on every pool and window tested", () => {
    // The finding the panel prints. A future engine change that made width hurt the
    // score would fail here and the sentence would become false rather than stale.
    for (const pool of [ORCA, RAYDIUM, PANCAKE]) {
      for (const lookbackDays of [30, 90]) {
        const sensitivity = diagnose(pool, 10, lookbackDays).widthSensitivity;

        expect(sensitivity).not.toBeNull();
        expect(sensitivity!.monotone).toBe(true);
      }
    }
  });

  it("moves the score a lot on a volatile pair and very little on a stable one", () => {
    // The span is a measurement, not a constant, and the difference between these two
    // is itself the finding: width only moves the score as far as the price travels.
    // SOL/USDC leaves a ±1% band immediately, so the sweep spans 34.5 points;
    // USDT/USDC never leaves it, so the same sweep spans 4.4. A panel that printed one
    // number for both would be describing its own arithmetic rather than the data.
    expect(diagnose(ORCA, 10).widthSensitivity!.span).toBeCloseTo(34.48, 1);
    expect(diagnose(RAYDIUM, 10).widthSensitivity!.span).toBeCloseTo(34.48, 1);
    expect(diagnose(PANCAKE, 10).widthSensitivity!.span).toBeCloseTo(4.45, 1);
  });

  it("measures the 30-day ±10% Orca sweep as the recorded run did", () => {
    const sensitivity = diagnose(ORCA, 10).widthSensitivity!;

    expect(sensitivity.min.total).toBeCloseTo(57.9, 1);
    expect(sensitivity.max.total).toBeCloseTo(92.4, 1);
    expect(sensitivity.max.widthPct).toBe(35);
    expect(sensitivity.widest.total).toBeCloseTo(92.4, 1);
  });

  it("sweeps the widths the config declares, not a list invented here", () => {
    // The panel and the Range Curve must describe the same sweep, so the width list
    // comes from `config.curve` in both.
    const sensitivity = diagnose(ORCA, 10).widthSensitivity!;

    expect(sensitivity.points[0]?.widthPct).toBe(CONFIG.curve.minWidthPct);
    // 99, not 100: a 100% half-width makes the lower bound zero.
    expect(sensitivity.points[sensitivity.points.length - 1]?.widthPct).toBe(99);
    expect(sensitivity.points).toHaveLength(99);
  });

  it("plateaus before the widest width, so the panel cannot call it an optimum", () => {
    // Once every close is in range the extra width buys nothing, and the score holds.
    // Reporting the turning point as "best" would be the recommendation the product
    // refuses to make.
    const sensitivity = diagnose(ORCA, 10).widthSensitivity!;

    expect(sensitivity.plateaus).toBe(true);
    expect(sensitivity.max.widthPct).toBeLessThan(99);
  });
});
