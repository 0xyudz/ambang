/**
 * The net result at one width, read out from the chart.
 *
 * ## Why this reads the curve instead of simulating again
 *
 * The readout must be the same number the line is drawn at. Re-running `simulate`
 * for the selected width would be a second computation of the same thing, and a
 * discrepancy — a different fee tier, a stale config — would put a number under the
 * chart that disagrees with the dot on it. So the readout reads the points the chart
 * already drew.
 *
 * ## Why the two curves are matched by width, not by array position
 *
 * The two sweeps are separate calls to `computeRangeCurve`, and each counts its own
 * skips. On the committed snapshots both skip exactly one width and therefore line
 * up — but that is a coincidence of the data, not a property of the function. Indexing
 * both arrays by the same position would, the first time the two curves skipped
 * different widths, report the costs-included net for a *different* width than the one
 * the readout names. Matching on `widthPct` cannot make that mistake.
 *
 * ## Why the width is not rounded to a whole number
 *
 * The sweep steps by 1% today, so every width is already an integer, and rounding
 * would be invisible. It is not rounded because the step comes from
 * `config.curve.stepPct`: a config with a 0.5% step would produce widths that a
 * rounding readout would report as two different samples at the same value.
 */
import { formatPctPoints } from "../../../../core/format/pct.js";
import { formatUsd, formatUsdSigned } from "../../../../core/format/usd.js";
import type { CurvePoint } from "../../../../core/engine/curve/range-curve.js";

/** One line naming the width and what the two curves say about it. */
export function curveReadout(input: {
  readonly index: number;
  readonly withoutCosts: readonly CurvePoint[];
  readonly withCosts: readonly CurvePoint[];
}): string {
  const off = input.withoutCosts[input.index];
  if (off === undefined) return "No measured width at this position.";

  const width = `±${formatPctPoints(off.widthPct, 0)}`;
  const on = netAtWidth(input.withCosts, off.widthPct);
  if (on === null) {
    return (
      `${width}: ${formatUsdSigned(off.netUsd)} net with costs excluded. ` +
      "This width has no costs-included measurement."
    );
  }

  return (
    `${width}: ${formatUsdSigned(off.netUsd)} net with costs excluded, ` +
    `${formatUsdSigned(on.netUsd)} with costs included. ` +
    `Costs take ${formatUsd(off.netUsd - on.netUsd)}.`
  );
}

/**
 * The net at the user's chosen width, for the line under the slider.
 *
 * `null` when the width is not one of the swept points. That happens when the
 * user's width falls between steps, and reporting the nearest step's number would
 * be reporting a different width than the one on the slider.
 */
export function netAtWidth(
  points: readonly CurvePoint[],
  widthPct: number,
): CurvePoint | null {
  return points.find((point) => point.widthPct === widthPct) ?? null;
}
