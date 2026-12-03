/**
 * Checks 1 and 2: the two impermanent-loss formulas.
 *
 * ## Why check 1 compares against the closed form rather than against a number
 *
 * `-5.72%` is the value at `k = 2`, but writing that literal into the check would
 * make the check compare the engine against itself on the day it was written. The
 * closed form `2·√2/3 − 1` is derived independently of the engine's arithmetic, so a
 * sign error, a swapped ratio or a missing clamp in `constant-product.ts` moves one
 * side and not the other.
 *
 * ## Why check 2 is the interesting one
 *
 * A concentrated position is not a different model from a constant-product pool; it
 * is the same model with bounds. As the bounds widen, the piecewise value function
 * converges to the constant-product one. If it did not, the two IL figures on the
 * site would be describing different worlds and a user comparing a CLMM pool to a CP
 * pool would be comparing nothing.
 *
 * The tolerance is stated, not hidden: 10⁻⁵, which is three orders of magnitude
 * tighter than the −1.61% loss being compared and still loose enough that the check
 * does not fail on the last bit of a `sqrt`.
 *
 * ## Why the range factor is 10⁸ and not something rounder
 *
 * The residual falls as `1/√F`, not `1/F`: the concentrated value function is written
 * in terms of the square roots of the bounds, so widening the range by a factor `F`
 * only shrinks the truncation error by `√F`. Measured on the committed Raydium
 * snapshot, the gap against the constant-product value is 1.6×10⁻⁵ at `F = 10⁶`,
 * 5.1×10⁻⁶ at 10⁷ and 1.6×10⁻⁶ at 10⁸.
 *
 * That matters because the first version of this check used `F = 10⁶` and a 10⁻⁵
 * tolerance, and the row came out **red** on the real data at 1.61×10⁻⁵. The engine
 * was not wrong; the factor had been chosen against a rate that does not hold. The
 * factor moved, the tolerance stayed: a tolerance is a statement about how close the
 * two models must be, and loosening it to make a row green is the failure mode this
 * page exists to argue against.
 */
import { concentratedIl } from "../../../../core/engine/il/concentrated.js";
import { constantProductIl } from "../../../../core/engine/il/constant-product.js";
import { formatPct } from "../../../../core/format/pct.js";
import { cannotRun, describePool } from "./check-types.js";
import type { CheckOutcome, JudgeCheck, JudgeContext, JudgeTarget } from "./check-types.js";

/** How far out the "wide range" is pushed, as a factor either side of entry. */
const WIDE_RANGE_FACTOR = 1e8;

/** Three orders of magnitude tighter than the loss it compares; see the header. */
export const CONVERGENCE_TOLERANCE = 1e-5;

/** The exact value `2·sqrt(2)/3 − 1`, which is what `k = 2` must produce. */
export const CP_IL_AT_DOUBLE = (2 * Math.sqrt(2)) / 3 - 1;

/**
 * The pool whose price moved furthest from its own entry, so check 2 tests a real
 * move rather than a ratio of 1 where every model agrees for free.
 */
function movedTarget(context: JudgeContext): JudgeTarget | null {
  let best: JudgeTarget | null = null;
  let bestMove = 0;

  for (const target of context.targets) {
    const move = Math.abs(entryAndSpot(target).ratio - 1);
    if (best === null || move > bestMove) {
      best = target;
      bestMove = move;
    }
  }

  return best;
}

/** The entry price of the window and the final close, with their ratio. */
function entryAndSpot(target: JudgeTarget): {
  readonly entry: number;
  readonly spot: number;
  readonly ratio: number;
} {
  const window = target.snapshot.series.day.slice(-target.params.lookbackDays);
  const entry = window[0]![4];
  const spot = window[window.length - 1]![4];

  return { entry, spot, ratio: spot / entry };
}

/**
 * Check 1 — `k = 2` must produce the closed form, on every committed snapshot.
 *
 * Run on all targets rather than one: the formula has no pool-dependent input beyond
 * the two prices, so any pool disagreeing means the caller is passing the wrong
 * prices. The prices are each snapshot's own entry price and twice that, not a bare
 * `(1, 2)`: the ratio is what the formula reads, and using the real magnitudes means
 * the row exercises the arithmetic at the scale the site actually runs it.
 */
function checkConstantProduct(context: JudgeContext): CheckOutcome {
  if (context.targets.length === 0) return cannotRun("No committed snapshot is loaded.");

  const measured = context.targets.map((target) => {
    const entry = entryAndSpot(target).entry;
    return constantProductIl(entry, entry * 2);
  });
  const worst = measured.reduce((far, value) =>
    Math.abs(value - CP_IL_AT_DOUBLE) > Math.abs(far - CP_IL_AT_DOUBLE) ? value : far,
  );
  const gap = Math.abs(worst - CP_IL_AT_DOUBLE);
  const names = context.targets.map(describePool).join(", ");

  return {
    passed: gap < 1e-12,
    actual: formatPct(worst),
    expected: formatPct(CP_IL_AT_DOUBLE),
    detail:
      `Doubling the entry price on ${names} produced ${formatPct(worst)}; the closed form ` +
      `2·sqrt(2)/3 − 1 is ${formatPct(CP_IL_AT_DOUBLE)}. Largest gap ${gap.toExponential(1)}.`,
  };
}

/**
 * Check 2 — a very wide concentrated range must converge to the constant-product IL.
 *
 * Uses the entry price and the final close of the pool that moved most, so the
 * comparison is between two non-zero numbers.
 */
function checkConvergence(context: JudgeContext): CheckOutcome {
  const target = movedTarget(context);
  if (target === null) return cannotRun("No committed snapshot is loaded.");

  const { entry, spot, ratio } = entryAndSpot(target);
  const wide = concentratedIl(
    { lower: entry / WIDE_RANGE_FACTOR, upper: entry * WIDE_RANGE_FACTOR, sizeUsd: target.params.size },
    entry,
    spot,
  );
  const cp = constantProductIl(entry, spot);
  const gap = Math.abs(wide - cp);

  return {
    passed: gap < CONVERGENCE_TOLERANCE,
    actual: formatPct(wide),
    expected: formatPct(cp),
    detail:
      `${describePool(target)} moved ${formatPct(ratio - 1)} from entry to close. A range of ` +
      `±${WIDE_RANGE_FACTOR.toExponential(0)} around entry gives ${formatPct(wide)} against a ` +
      `constant-product ${formatPct(cp)}; gap ${gap.toExponential(2)}.`,
  };
}

export const IL_CHECKS: readonly JudgeCheck[] = [
  {
    id: "il-constant-product",
    name: "Impermanent loss, constant product, k = 2",
    why: "The engine's arithmetic against a closed form derived independently of it.",
    run: checkConstantProduct,
  },
  {
    id: "il-converges",
    name: "Impermanent loss, CLMM wide range, converges to constant product",
    why: "The two models must describe the same world, or the two IL figures are not comparable.",
    run: checkConvergence,
  },
];
