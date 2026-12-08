import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { computeRow } from "../../../../core/engine/stability/stability-row.js";
import { RunRefused } from "../../../../core/engine/gate/require-run.js";
import { authorizedGate, refusedGate } from "../../../unit/registry/gate.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { SimulateInput } from "../../../../core/types/simulate-io.js";

/**
 * One row of the grid, measured against the committed Raydium snapshot.
 *
 * The shares here are pinned rather than hand-computed: they are the output of 189
 * simulations per cell, and a hand-computed substitute would be a second
 * implementation of the engine. What the assertions establish is that the share is
 * a share (between 0 and 1), that it moves with width in the direction the model
 * implies, and that the failures and windows are accounted for separately.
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

const BASE: SimulateInput = {
  pool: SNAPSHOT.pool,
  candles: CANDLES,
  params: PARAMS,
  config: CONFIG,
  now: "2026-12-04T00:00:00Z",
  resultId: "stability-row-test",
};

function rowAt(widthPct: number, windowDays: readonly number[] = [30]) {
  return computeRow({
    gate: authorizedGate({ params: PARAMS }),
    base: BASE,
    candles: CANDLES,
    widthPct,
    windowDays,
    minWindows: CONFIG.stability.minWindowsPerCell,
  });
}

describe("the engine is unreachable behind a refused gate", () => {
  it("throws from computeRow itself, not only from the grid above it", () => {
    // This function is exported and is the only `simulate` caller in the Stability path,
    // so the gate has to be enforced *here*. A check one level up would leave a direct
    // caller with an unguarded engine — the bypass §7.7 exists to close.
    expect(() =>
      computeRow({
        gate: refusedGate(),
        base: BASE,
        candles: CANDLES,
        widthPct: 10,
        windowDays: [30],
        minWindows: CONFIG.stability.minWindowsPerCell,
      }),
    ).toThrow(RunRefused);
  });

  it("refuses before the first window, even when the width is invalid", () => {
    // `widthPct: -1` is a caller mistake. If the gate ran second, this would throw the
    // width error and the gate would look satisfied.
    expect(() =>
      computeRow({
        gate: refusedGate(),
        base: BASE,
        candles: CANDLES,
        widthPct: -1,
        windowDays: [30],
        minWindows: CONFIG.stability.minWindowsPerCell,
      }),
    ).toThrow(RunRefused);
  });
});

describe("a cell on the committed snapshot", () => {
  it("counts one window per starting point", () => {
    // 218 candles, 30-day window: 189 starts.
    expect(rowAt(10).cells[0]!.windows).toBe(189);
  });

  it("simulates every window without a failure", () => {
    // Entry-centred bounds keep the entry inside its own range, so clean data
    // cannot make the engine refuse a window.
    expect(rowAt(10).cells[0]!.failures).toBe(0);
  });

  it("reports a share between zero and one", () => {
    const survival = rowAt(10).cells[0]!.survival;

    expect(survival).not.toBeNull();
    expect(survival!).toBeGreaterThanOrEqual(0);
    expect(survival!).toBeLessThanOrEqual(1);
  });

  it("pins the measured share at ±10% over 30 days", () => {
    expect(rowAt(10).cells[0]!.survival).toBeCloseTo(0.677249, 5);
  });
});

describe("the share rises with width", () => {
  it("survives less often at ±1% than at ±50%", () => {
    const narrow = rowAt(1).cells[0]!.survival!;
    const wide = rowAt(50).cells[0]!.survival!;

    expect(narrow).toBeLessThan(wide);
  });

  it("survives more often at ±30% than at ±2%", () => {
    expect(rowAt(2).cells[0]!.survival!).toBeLessThan(rowAt(30).cells[0]!.survival!);
  });
});

describe("the row summary", () => {
  const row = rowAt(10, [7, 30, 120]);

  it("keeps one cell per period, in the order given", () => {
    expect(row.cells.map((cell) => cell.windowDays)).toEqual([7, 30, 120]);
  });

  it("takes the worst share across periods, not the average", () => {
    const shares = row.cells.map((cell) => cell.survival!);

    expect(row.worstSurvival).toBe(Math.min(...shares));
  });

  it("takes the best share across periods", () => {
    const shares = row.cells.map((cell) => cell.survival!);

    expect(row.bestSurvival).toBe(Math.max(...shares));
  });

  it("carries the width it measured", () => {
    expect(row.widthPct).toBe(10);
  });
});

describe("a period the series cannot support", () => {
  it("is null rather than zero", () => {
    // The snapshot has 218 candles, so a 500-day window has no starting point at
    // all. A zero would claim every window lost; null says nothing was measured.
    const row = rowAt(10, [500]);

    expect(row.cells[0]!.survival).toBeNull();
    expect(row.cells[0]!.windows).toBe(0);
    expect(row.worstSurvival).toBeNull();
    expect(row.bestSurvival).toBeNull();
  });

  it("leaves the other cells measurable", () => {
    const row = rowAt(10, [500, 30]);

    expect(row.cells[0]!.survival).toBeNull();
    expect(row.cells[1]!.survival).not.toBeNull();
    expect(row.worstSurvival).toBe(row.cells[1]!.survival);
  });
});
