/**
 * Checks 3 and 4: fee revenue and the cost model.
 *
 * ## Check 3 — a position that is never in range earns nothing
 *
 * The claim is exactness, not smallness: the engine must return `0`, not `1e-18`.
 * A residue would let a position that never earned a cent clear a `fee > 0` test and
 * would render as `$0.00` while being, arithmetically, a lie. So the range is built
 * above every high in the series and the check asserts `=== 0`.
 *
 * ## Check 4 — costs flip the sign of net
 *
 * This is the check that has to be built from real data or not run at all. The brief
 * asks for "a real pool and width where the sign flips"; on the committed snapshots
 * one exists, at a 2% half-width on Raydium SOL/USDC, where a tight range earns a
 * little fee without costs and loses more than it earned with them.
 *
 * The search is a real search, not a lookup: it walks the pool's whole width range
 * and reports the first width where `net > 0` without costs becomes `net <= 0` with
 * them. If no such width exists on any committed snapshot, the row says so and fails
 * — it does not silently pass.
 */
import { simulate } from "../../../../core/engine/simulate.js";
import { gateRefusal, requireRun } from "../../../../core/engine/gate/require-run.js";
import { computeFeeSeries } from "../../../../core/engine/fees/daily-fee.js";
import { formatUsd, formatUsdSigned } from "../../../../core/format/usd.js";
import { formatPctPoints } from "../../../../core/format/pct.js";
import { cannotRun, describePool, refusedSentence } from "./check-types.js";
import type { CheckOutcome, JudgeCheck, JudgeContext, JudgeTarget } from "./check-types.js";

/** Fixed so the fee total is reproducible; the engine never reads a clock. */
const FIXED_NOW = "1970-01-01T00:00:00.000Z";

/**
 * A deliberately small but non-zero share.
 *
 * It must not be zero: if it were, the total would be zero for a reason that has
 * nothing to do with the range, and the check would prove nothing. A small share
 * keeps the arithmetic away from overflow while making it clear the zero came from
 * the bounds, not from the inputs.
 */
const PROBE_SHARE = 0.0002;

/**
 * The range is placed entirely above the series' highest high, so every day is out
 * of range by construction and no rounding can put one back inside.
 */
function outOfRangeBounds(target: JudgeTarget): { readonly lower: number; readonly upper: number } {
  const highs = target.snapshot.series.day.map((candle) => candle[2]);
  const highest = Math.max(...highs);

  return { lower: highest * 2, upper: highest * 3 };
}

function checkFeeZero(context: JudgeContext): CheckOutcome {
  const target = context.targets[0];
  if (target === undefined) return cannotRun("No committed snapshot is loaded.");

  const bounds = outOfRangeBounds(target);
  const total = computeFeeSeries(
    target.snapshot.series.day,
    { feeTier: target.params.feeTier, share: PROBE_SHARE },
    bounds,
  ).total;

  return {
    passed: total === 0,
    // Not `formatUsdSigned(total)`: that would print `+$0.00` for a residue of
    // `1e-18` as well as for a true zero, and a true zero is the entire claim. The
    // row shows the value the comparison actually reads.
    actual: total === 0 ? "exactly 0" : total.toExponential(3),
    expected: "exactly 0",
    detail:
      `${describePool(target)}: a range of ${formatUsd(bounds.lower)} to ` +
      `${formatUsd(bounds.upper)} sits above every high in the series, so all ` +
      `${target.snapshot.series.day.length} days are out of range. Total fee ` +
      `${formatUsdSigned(total)} over ${target.snapshot.series.day.length} days.`,
  };
}

/** One width where costs move the net from positive to non-positive. */
type Flip = {
  readonly widthPct: number;
  readonly without: number;
  readonly withCosts: number;
};

/**
 * Every width on one pool where including costs changes the sign of the net.
 *
 * `includeCosts` is the only field that varies, so the two runs are the same
 * simulation with one flag — which is what makes the pair a fair comparison rather
 * than two different questions.
 *
 * `requireRun` stands immediately before the first `simulate`, not before the loop
 * body's arithmetic: the whole loop is engine calls, so the check belongs at the
 * boundary of the loop rather than repeated once per width.
 */
function flipsFor(context: JudgeContext, target: JudgeTarget): readonly Flip[] {
  requireRun(target.gate);

  const { curve } = context.config;
  const flips: Flip[] = [];

  for (let widthPct = curve.minWidthPct; widthPct < curve.maxWidthPct; widthPct += curve.stepPct) {
    const base = {
      pool: target.snapshot.pool,
      candles: target.snapshot.series.day,
      config: context.config,
      now: FIXED_NOW,
      resultId: "judge-lab",
    };
    const params = { ...target.params, widthPct };

    const without = simulate({ ...base, params: { ...params, includeCosts: false } }).summary.netUsd;
    if (without <= 0) continue;

    const withCosts = simulate({ ...base, params: { ...params, includeCosts: true } }).summary.netUsd;
    if (withCosts <= 0) flips.push({ widthPct, without, withCosts });
  }

  return flips;
}

/**
 * Check 4 — the first real sign flip across every committed snapshot.
 *
 * The row reports both numbers and the width, so a reader can re-run the same
 * simulation from the result page and see the same pair.
 *
 * A pool whose gate refused is **skipped**, not fatal: the lab holds several pools and
 * one of them being unclassified must not hide a flip that another pool genuinely
 * shows. If every pool refused, the row says which rule stopped it, because "no such
 * case" would then be a claim about data nobody was allowed to read.
 */
function checkCostFlip(context: JudgeContext): CheckOutcome {
  if (context.targets.length === 0) return cannotRun("No committed snapshot is loaded.");

  const found = firstFlip(context);
  if (found.kind === "refused") return cannotRun(refusedSentence(found.target, found.refusal));
  if (found.kind === "none") return noFlipOutcome();

  const { target, flip } = found;

  return {
    passed: true,
    actual: `${formatUsdSigned(flip.without)} → ${formatUsdSigned(flip.withCosts)}`,
    expected: "positive without costs, non-positive with them",
    detail:
      `${describePool(target)} at ${formatPctPoints(flip.widthPct, 0)} half-width, ` +
      `${formatUsd(target.params.size)} position: net ${formatUsdSigned(flip.without)} ` +
      `with costs excluded, ${formatUsdSigned(flip.withCosts)} with them.`,
  };
}

/** Nothing to demonstrate, stated as a finding rather than as a pass. */
function noFlipOutcome(): CheckOutcome {
  return {
    passed: false,
    actual: "no such case",
    expected: "a width where costs change the sign of net",
    detail:
      "No width on any committed snapshot earned a positive net without costs and a " +
      "non-positive net with them. This check has nothing to demonstrate, and reporting " +
      "a pass would be a claim nobody measured.",
  };
}

type FlipSearch =
  | { readonly kind: "found"; readonly target: JudgeTarget; readonly flip: Flip }
  | { readonly kind: "none" }
  | {
      readonly kind: "refused";
      readonly target: JudgeTarget;
      readonly refusal: { readonly rule: string; readonly reason: string };
    };

/**
 * The first flip on the first snapshot that has one, in a stable order.
 *
 * The gate is read before the engine call so a refusal is a sentence about the pool
 * that caused it rather than an exception from inside a loop.
 */
function firstFlip(context: JudgeContext): FlipSearch {
  let firstRefusal: FlipSearch | null = null;

  for (const target of context.targets) {
    const refusal = gateRefusal(target.gate);
    if (refusal !== null) {
      firstRefusal ??= { kind: "refused", target, refusal };
      continue;
    }

    const [flip] = flipsFor(context, target);
    if (flip !== undefined) return { kind: "found", target, flip };
  }

  return firstRefusal ?? { kind: "none" };
}

export const FEE_CHECKS: readonly JudgeCheck[] = [
  {
    id: "fee-zero-out-of-range",
    name: "Fee is exactly zero when every day is out of range",
    why: "A residue would let a position that never earned anything clear a fee > 0 test.",
    run: checkFeeZero,
  },
  {
    id: "costs-flip-sign",
    name: "Costs flip the sign of net",
    why: "The cost model is the difference between a range that looks profitable and one that is not.",
    run: checkCostFlip,
  },
];
