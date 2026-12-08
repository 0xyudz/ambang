import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { assembleGrid, computeStabilityGrid, stabilityRowAt } from "../../../../core/engine/stability/stability-grid.js";
import { RunRefused } from "../../../../core/engine/gate/require-run.js";
import { authorizedGate, refusedGate } from "../../../unit/registry/gate.js";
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
 *
 * ## Why the request carries a gate
 *
 * Phase 3.12 §7.7: `computeStabilityGrid` → `stabilityRowAt` → `simulate` is a side door
 * unless something stands in front of it. `stabilityRowAt` calls `requireRun` before
 * `computeRow`, so a refused gate throws before a single window is simulated. The gate
 * here is computed by `authorizedGate()`, which runs the real `gateRun` over the
 * synthetic registry in `tests/unit/registry/fixture.ts` — the same function the page
 * calls, over evidence a test supplied. The refused path has its own block at the end.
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
  gate: authorizedGate({ params: PARAMS }),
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

describe("the engine is unreachable behind a refused gate", () => {
  /** The request above, with a gate the classifier refused. */
  const refused = { ...REQUEST, gate: refusedGate() };

  it("throws from a single row before any window is simulated", () => {
    // `stabilityRowAt` is the only path from the grid to `simulate`, so the check lives
    // there. A refused gate must not be answerable with a row of zeroes.
    expect(() => stabilityRowAt(refused, 10)).toThrow(RunRefused);
  });

  it("throws from the full grid too, before the first width", () => {
    expect(() => computeStabilityGrid(refused)).toThrow(RunRefused);
  });

  it("carries the classifier's own rule and reason", () => {
    let thrown: unknown = null;
    try {
      stabilityRowAt(refused, 10);
    } catch (caught) {
      thrown = caught;
    }

    expect(thrown).toBeInstanceOf(RunRefused);
    expect((thrown as RunRefused).rule).toBe("R01");
    expect((thrown as RunRefused).message).toContain("registry-malformed");
  });

  it("refuses before the width is validated, so the gate is not conditional", () => {
    // `widthPct: -1` is a caller mistake. If the gate ran second, this would throw the
    // width error and the gate would look satisfied.
    expect(() => stabilityRowAt(refused, -1)).toThrow(RunRefused);
  });

  it("still assembles a grid from rows, because assembly runs no engine", () => {
    // `assembleGrid` is pure selection over rows that were already measured, so it has
    // no gate and must not need one. A gate there would be a check with nothing to
    // protect.
    expect(gridOf({ 1: 0.9 }).robustWidthPct).toBe(1);
  });
});
