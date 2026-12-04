import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { assembleGrid, computeStabilityGrid, stabilityRowAt } from "../../../../core/engine/stability/stability-grid.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { SimulateInput } from "../../../../core/types/simulate-io.js";
import type { StabilityRow } from "../../../../core/types/stability.js";

/**
 * The grid's job is to answer "is there a width that survived every period", and
 * its failure mode is answering it from a partial grid.
 *
 * The `robustWidthPct` assertions are the ones that matter: it must be the
 * *narrowest* qualifying width, it must be `null` when nothing qualifies, and it
 * must be `null` while rows are still arriving — a width named from half a grid
 * could be beaten by a narrower one that had not been computed yet.
 */

const CONFIG = JSON.parse(
  readFileSync(new URL("../../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const SNAPSHOT = JSON.parse(
  readFileSync(
    new URL(
      "../../../../data/snapshots/3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv/2026-12-04.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as { readonly pool: SimulateInput["pool"]; readonly series: { readonly day: readonly Candle[] } };

const CANDLES = SNAPSHOT.series.day;

const PARAMS: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 30,
  model: "clmm",
  includeCosts: true,
  gasUsd: 0.02,
  swappedFraction: 0.5,
  feeTier: 0.0025,
};

const REQUEST = {
  base: {
    pool: SNAPSHOT.pool,
    candles: CANDLES,
    params: PARAMS,
    config: CONFIG,
    now: "2026-12-04T00:00:00Z",
    resultId: "stability-grid-test",
  } satisfies SimulateInput,
  candles: CANDLES,
  params: PARAMS,
  config: CONFIG,
};

/** A row with a chosen worst share, so the selector can be tested without the engine. */
function rowWith(widthPct: number, worst: number | null): StabilityRow {
  return { widthPct, cells: [], worstSurvival: worst, bestSurvival: worst };
}

/**
 * A complete grid: every configured width present, all failing by default.
 *
 * `assembleGrid` only names a robust width when every configured width has a row,
 * so a partial set cannot be used to test the selector — the completeness guard
 * would answer `null` before the selector ran. This builds the full set and lets
 * a case override the widths it cares about.
 */
function gridOf(overrides: Readonly<Record<number, number | null>>): ReturnType<typeof assembleGrid> {
  const rows = CONFIG.stability.widthsPct.map((width) =>
    rowWith(width, width in overrides ? overrides[width]! : 0),
  );
  return assembleGrid(REQUEST, rows);
}

describe("choosing the robust width", () => {
  it("takes the narrowest qualifying width, not the widest", () => {
    expect(gridOf({ 1: 0.2, 5: 0.9, 50: 1 }).robustWidthPct).toBe(5);
  });

  it("is null when no width qualifies", () => {
    expect(gridOf({ 1: 0.2, 50: 0.79 }).robustWidthPct).toBeNull();
  });

  it("treats a width with no measurable period as not qualifying", () => {
    expect(gridOf({ 1: null, 5: 0.9 }).robustWidthPct).toBe(5);
  });

  it("accepts a width exactly at the target", () => {
    expect(gridOf({ 5: CONFIG.stability.survivalTarget }).robustWidthPct).toBe(5);
  });

  it("prefers a narrower width over a wider one that also qualifies", () => {
    expect(gridOf({ 3: 0.85, 20: 1 }).robustWidthPct).toBe(3);
  });
});

describe("the whole grid on the committed snapshot", () => {
  const grid = computeStabilityGrid(REQUEST);

  it("has one row per configured width", () => {
    expect(grid.rows).toHaveLength(CONFIG.stability.widthsPct.length);
    expect(grid.rows.map((row) => row.widthPct)).toEqual([...CONFIG.stability.widthsPct]);
  });

  it("has one cell per configured period", () => {
    expect(grid.windowDays).toEqual([...CONFIG.stability.windowDays]);
    expect(grid.rows[0]!.cells).toHaveLength(CONFIG.stability.windowDays.length);
  });

  it("pins the narrowest robust width on this pool", () => {
    // Measured, not hand-computed: ±15% is the first width whose worst period
    // clears the configured 80% target on Raydium's recorded history.
    expect(grid.robustWidthPct).toBe(15);
  });

  it("carries the target it measured against", () => {
    expect(grid.survivalTarget).toBe(CONFIG.stability.survivalTarget);
  });
});

describe("a grid that is still being computed", () => {
  it("reports no robust width from a partial set of rows", () => {
    const grid = assembleGrid(REQUEST, [rowWith(1, 1), rowWith(2, 1)]);

    expect(grid.robustWidthPct).toBeNull();
  });

  it("keeps the rows it has", () => {
    const grid = assembleGrid(REQUEST, [rowWith(1, 1)]);

    expect(grid.rows).toHaveLength(1);
    expect(grid.widthsPct).toHaveLength(CONFIG.stability.widthsPct.length);
  });
});

describe("one row at a time", () => {
  it("matches the row the full grid produces", () => {
    const full = computeStabilityGrid(REQUEST);
    const single = stabilityRowAt(REQUEST, 10);

    expect(single).toEqual(full.rows.find((row) => row.widthPct === 10));
  });
});
