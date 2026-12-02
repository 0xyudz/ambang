/**
 * The range curve: net result as a function of range width.
 *
 * Sweeps `widthPct` across `config.curve` and calls `simulate()` for each step,
 * so the curve and the single simulation can never disagree — there is one
 * engine, and the curve is that engine run 99 times.
 *
 * ## The shape this actually produces, and why
 *
 * The brief expects an interior optimum: a tight range earns more fee per dollar,
 * exits constantly, and once exits are priced the best width moves outward. That
 * is the demo moment the product was designed around.
 *
 * Measured on all three committed snapshots, it does not happen. `netUsd` is
 * **monotonically increasing** across the whole sweep (0 violations at 1% steps)
 * and the optimum sits at the widest width on every pool, with costs and without.
 *
 * The reason is structural, not a tuning problem. The fee is
 *
 * ```
 * fee = volumeUsd * feeTier * share * fractionInRange
 * ```
 *
 * and `share = size / (tvl + size)` has **no width term**. Of the four factors,
 * only `fractionInRange` responds to width, and it can only rise as the range
 * widens. So width has exactly one effect in this model, and it always helps.
 *
 * In a real CLMM the missing effect is capital efficiency: the same $1,000 in a
 * ±1% range provides roughly 200x the liquidity of a full-range position, which
 * is what makes tight ranges earn more per dollar and creates the trade-off. That
 * cannot be recovered from Coingecko data. `reserve_in_usd` is a single total
 * that already includes every LP's concentrated position, so multiplying `share`
 * by a width-efficiency factor would count the same capital twice — at ±1% it
 * reports $236,000 of fees on a $1,000 position over 90 days. The input that
 * would be needed is the tick-level liquidity distribution, which the API does
 * not expose.
 *
 * So the curve is built as specified and its real shape is reported. The UI must
 * not present a monotone curve as evidence that wider is better; what it can
 * honestly show is where the curve **flattens**, which is where extra width stops
 * buying anything.
 */
import { simulate } from "../simulate.js";
import type { Candle } from "../../types/candle.js";
import type { AmbangConfig } from "../../types/config.js";
import type { PoolMeta } from "../../types/pool-meta.js";
import type { SimParams } from "../../types/sim-params.js";
import type { SimulateInput } from "../../types/simulate-io.js";

export type CurvePoint = {
  readonly widthPct: number;
  readonly netUsd: number;
  readonly feeUsd: number;
  readonly ilUsd: number;
  readonly costUsd: number;
};

export type CurveInput = {
  readonly pool: PoolMeta;
  readonly candles: readonly Candle[];
  readonly params: SimParams;
  readonly config: AmbangConfig;
  readonly now: string;
  readonly resultId: string;
};

export type RangeCurve = {
  readonly points: readonly CurvePoint[];
  /** Widths where `simulate` threw. Counted, never silently dropped. */
  readonly skipped: number;
};

/**
 * More than this fraction of the sweep failing means something is wrong upstream,
 * not that some widths are unsimulatable. 10% of 99 steps is 10 points.
 */
const MAX_SKIP_FRACTION = 0.1;

export function computeRangeCurve(input: CurveInput): RangeCurve {
  const { curve } = input.config;
  const widths = enumerateWidths(curve.minWidthPct, curve.maxWidthPct, curve.stepPct);

  const points: CurvePoint[] = [];
  let skipped = 0;

  for (const widthPct of widths) {
    const point = pointAt(input, widthPct);
    if (point === null) {
      skipped += 1;
    } else {
      points.push(point);
    }
  }

  // Throwing on a mostly-empty curve rather than returning it: a curve with
  // invisible holes is a misleading curve, and one with most points missing is
  // not a curve at all.
  if (widths.length > 0 && skipped / widths.length > MAX_SKIP_FRACTION) {
    throw new RangeError(
      `computeRangeCurve: ${skipped} of ${widths.length} widths could not be simulated, ` +
        `above the ${MAX_SKIP_FRACTION * 100}% limit. The input is wrong, not the widths.`,
    );
  }

  return { points, skipped };
}

/**
 * The widths to sweep, inclusive of both ends.
 *
 * `stepPct <= 0` would loop forever, so it throws rather than being silently
 * coerced to something safe — a config with a zero step is a bug worth seeing.
 */
function enumerateWidths(min: number, max: number, step: number): readonly number[] {
  if (!Number.isFinite(step) || step <= 0) {
    throw new RangeError(`computeRangeCurve: stepPct must be positive, got ${String(step)}.`);
  }

  const widths: number[] = [];
  for (let width = min; width <= max; width += step) {
    widths.push(width);
  }

  return widths;
}

/**
 * One point, or `null` when that width cannot be simulated.
 *
 * The only expected failure is a width the engine refuses (a 100% half-width
 * makes the lower bound zero, for instance). Those are skipped and counted. Any
 * other error is a real bug and is re-thrown rather than absorbed into the count,
 * because a silently swallowed `TypeError` would look like an unsimulatable width.
 */
function pointAt(input: CurveInput, widthPct: number): CurvePoint | null {
  const simulateInput: SimulateInput = {
    pool: input.pool,
    candles: input.candles,
    params: { ...input.params, widthPct },
    config: input.config,
    now: input.now,
    resultId: input.resultId,
  };

  try {
    const { summary } = simulate(simulateInput);

    return {
      widthPct,
      netUsd: summary.netUsd,
      feeUsd: summary.fee.mid,
      ilUsd: summary.ilUsd,
      costUsd: summary.entryCost + summary.exitCost + summary.rebalanceCost,
    };
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}
