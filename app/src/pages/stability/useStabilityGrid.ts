/**
 * Computing the grid one width at a time, so the screen can show progress.
 *
 * ## Why this is not a `useMemo`
 *
 * The exhaustive grid is 26,620 simulations on the largest committed snapshot and
 * takes about 1.1 seconds. A `useMemo` would block the first paint for that whole
 * second and then reveal the finished picture, which reads as a frozen tab. The rows
 * are computed in a chain of timeouts instead: each width's row is one synchronous
 * block of about a tenth of a second, and the reader watches the columns fill in.
 *
 * ## Why a timeout and not a worker
 *
 * A worker would need a second copy of the engine bundled for it, a message protocol,
 * and a test harness that does not exist yet — for a task whose longest block is
 * 100 ms. A `setTimeout(0)` between rows yields to the browser with none of that.
 * The yield is what matters, not the thread.
 *
 * ## Why a stale run is cancelled
 *
 * Changing the position re-runs the grid. Without the `cancelled` flag the rows of
 * the previous position would keep arriving and paint a grid that mixes two
 * positions — the same class of bug as a stale fetch, and harder to see because
 * every individual cell is a real measurement.
 *
 * ## Why the rows are keyed on a string
 *
 * The request object is rebuilt on every render of the page, so depending on it
 * would restart the grid continuously. `runKey` is the value of the request, which
 * keeps the dependency list to one string.
 */
import { useEffect, useRef, useState } from "react";

import { assembleGrid, stabilityRowAt } from "../../../../core/engine/stability/stability-grid.js";
import { gateRefusal } from "../../../../core/engine/gate/require-run.js";
import type { StabilityRequest } from "../../../../core/engine/stability/stability-grid.js";
import type { StabilityGrid } from "../../../../core/types/stability.js";

export type GridProgress =
  | { readonly status: "running"; readonly done: number; readonly total: number }
  | { readonly status: "ready"; readonly grid: StabilityGrid; readonly done: number; readonly total: number }
  | { readonly status: "refused"; readonly rule: string; readonly reason: string };

/** A value that identifies a request, so the effect can depend on it. */
export function runKey(request: StabilityRequest): string {
  const { size, widthPct, lookbackDays, model, includeCosts, gasUsd, swappedFraction, feeTier } =
    request.params;

  return JSON.stringify([
    request.base.pool.address,
    request.candles.length,
    request.candles[0]?.[0] ?? 0,
    request.candles[request.candles.length - 1]?.[0] ?? 0,
    size,
    widthPct,
    lookbackDays,
    model,
    includeCosts,
    gasUsd,
    swappedFraction,
    feeTier,
    request.config.stability.widthsPct,
    request.config.stability.windowDays,
    // The gate is part of the identity: a grid measured under one decision must not be
    // reused after the decision changes, and `false` is a different answer from `true`.
    request.gate.ok,
  ]);
}

export function useStabilityGrid(request: StabilityRequest): GridProgress {
  const [progress, setProgress] = useState<GridProgress>(() => ({
    status: "running",
    done: 0,
    total: request.config.stability.widthsPct.length,
  }));

  const key = runKey(request);
  const latest = useRef(request);
  latest.current = request;

  useEffect(() => {
    let cancelled = false;
    const widths = latest.current.config.stability.widthsPct;
    const rows: Parameters<typeof assembleGrid>[1][number][] = [];

    // The gate is read once, before the first row. `stabilityRowAt` would throw on a
    // refused gate — that is the engine boundary doing its job — but a render path must
    // not unmount, so the refusal is turned into a state the page can print.
    const refusal = gateRefusal(latest.current.gate);
    if (refusal !== null) {
      setProgress({ status: "refused", rule: refusal.rule, reason: refusal.reason });
      return () => {
        cancelled = true;
      };
    }

    setProgress({ status: "running", done: 0, total: widths.length });

    const step = (index: number): void => {
      if (cancelled) return;

      if (index >= widths.length) {
        const grid = assembleGrid(latest.current, rows);
        setProgress({ status: "ready", grid, done: widths.length, total: widths.length });
        return;
      }

      rows.push(stabilityRowAt(latest.current, widths[index]!));
      setProgress({ status: "running", done: index + 1, total: widths.length });
      setTimeout(() => step(index + 1), 0);
    };

    setTimeout(() => step(0), 0);

    return () => {
      cancelled = true;
    };
  }, [key]);

  return progress;
}
