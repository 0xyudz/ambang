/**
 * The simulator. Everything the UI shows comes out of this one function.
 *
 * Pure by construction: no clock, no randomness, no I/O. Given the same input it
 * returns a byte-identical output, which is what lets `scripts/verify.mjs`
 * recompute a result years later and compare it against an on-chain memo.
 *
 * ## The range is centred on the entry price, not on the last close
 *
 * The contract's step order says `spot = last candle's close` and then
 * `computeBounds(spot, widthPct)`, while impermanent loss is measured from
 * `candles[0].close`. Those two choices contradict each other, and on real data
 * the contradiction is not academic: against the three committed snapshots, the
 * entry price falls outside a spot-centred range for every half-width up to 10%
 * on two of the three pools. Raydium SOL/USDC entered at 82.88 and ended at
 * 72.54, so it needs a half-width of at least 25% before its own entry falls
 * inside its own range. Every narrower range would throw.
 *
 * The bounds are therefore built from the entry price. The brief agrees: its
 * worked example is a `±10%` range of `$65.14 – $79.62` around an entry of
 * `$72.38`, with the price ending at `$68.10` — the range is centred on the
 * entry, not on the end. The question is "given that I enter here, is this range
 * right?", so the range must surround the entry.
 *
 * `spot` is still reported, alongside `entryPrice` and the distance between them,
 * because a range centred on entry is easy to mistake for one centred on today.
 *
 * ## Costs are always computed; only their inclusion is optional
 *
 * With `includeCosts: false` the cost terms are still calculated and reported;
 * only `netUsd` excludes them. Reporting zero costs instead would make a
 * cost-free net look like a real net, and the UI would have nothing to disclose.
 */
import { assembleSummary } from "./assemble-summary.js";
import { clampParams } from "./clamp-params.js";
import { computeRebalanceCost } from "./costs/rebalance-cost.js";
import { estimateSlippage } from "./costs/slippage-estimate.js";
import { computeSwapCost } from "./costs/swap-cost.js";
import { computeFeeBandSeries } from "./fees/sensitivity-band.js";
import { concentratedIl } from "./il/concentrated.js";
import { constantProductIl } from "./il/constant-product.js";
import { selectModel } from "./il/select-model.js";
import { computeBounds } from "./range/bounds.js";
import { countExits } from "./range/exit-count.js";
import { computePositionHealth } from "./score/position-health.js";
import { buildDailyRows } from "./series.js";
import { requireReserve } from "./reserve.js";
import { sliceWindow } from "./window.js";
import type { Bounds } from "./range/bounds.js";
import type { Candle } from "../types/candle.js";
import type { SimParams } from "../types/sim-params.js";
import type { SimulateInput, SimulateOutput } from "../types/simulate-io.js";
import type { ModelChoice } from "./il/select-model.js";
import type { FeeBandSeries } from "./fees/sensitivity-band.js";
import type { CostBreakdown } from "./assemble-summary.js";

export function simulate(input: SimulateInput): SimulateOutput {
  const params = clampParams(input.params, input.config);
  const candles = sliceWindow(input.candles, params.lookbackDays);

  const entryPrice = candles[0]![4];
  const spot = candles[candles.length - 1]![4];
  const bounds = computeBounds(entryPrice, params.widthPct);
  const model = selectModel(input.pool.type, params.model);
  // Read before anything divides by it. A missing reserve used to reach
  // `estimateSlippage` as a `0` and surface as a slippage error, which pointed a
  // reader at the wrong module; `requireReserve` names the pool and the reason.
  const tvlUsd = requireReserve(input.pool.reserveInUsd, input.pool.address);

  const ilPct = finalIl({ model: model.model, bounds, entryPrice, spot, sizeUsd: params.size });
  const feeSeries = computeFeeBandSeries({
    candles,
    params: { feeTier: params.feeTier, sizeUsd: params.size },
    tvlUsd,
    bounds,
    factors: { low: input.config.tvlBand.lowFactor, high: input.config.tvlBand.highFactor },
  });

  return buildOutput({
    input,
    params,
    candles,
    bounds,
    model,
    entryPrice,
    spot,
    ilPct,
    feeSeries,
    costs: costBreakdown({ input, params, tvlUsd, candles, bounds }),
  });
}

type OutputInput = {
  readonly input: SimulateInput;
  readonly params: SimParams;
  readonly candles: readonly Candle[];
  readonly bounds: Bounds;
  readonly model: ModelChoice;
  readonly entryPrice: number;
  readonly spot: number;
  readonly ilPct: number;
  readonly feeSeries: FeeBandSeries;
  readonly costs: CostBreakdown;
};

function buildOutput(parts: OutputInput): SimulateOutput {
  const { input, params, candles, bounds, model, entryPrice, spot } = parts;
  const ilUsd = parts.ilPct * params.size;

  const summary = assembleSummary({
    params,
    candles,
    bounds,
    fee: parts.feeSeries.band,
    feeDailyMid: parts.feeSeries.daily.map((day) => day.mid),
    ilPct: parts.ilPct,
    ilUsd,
    costs: parts.costs,
    spot,
    entryPrice,
    model: model.model,
  });

  return {
    engineVersion: input.config.version,
    spot,
    entryPrice,
    spotVsEntryPct: (spot / entryPrice - 1) * 100,
    bounds,
    model,
    series: buildDailyRows({
      candles,
      bounds,
      model: model.model,
      entryPrice,
      sizeUsd: params.size,
      feeDaily: parts.feeSeries.daily,
    }),
    summary,
    health: computePositionHealth(summary, input.config),
  };
}

type FinalIlInput = {
  readonly model: "cp" | "clmm";
  readonly bounds: Bounds;
  readonly entryPrice: number;
  readonly spot: number;
  readonly sizeUsd: number;
};

/** The chosen model's IL, from the entry price to the final price. */
function finalIl(input: FinalIlInput): number {
  if (input.model === "clmm") {
    return concentratedIl(
      { lower: input.bounds.lower, upper: input.bounds.upper, sizeUsd: input.sizeUsd },
      input.entryPrice,
      input.spot,
    );
  }
  return constantProductIl(input.entryPrice, input.spot);
}

type CostInput = {
  readonly input: SimulateInput;
  readonly params: SimParams;
  readonly tvlUsd: number;
  readonly candles: readonly Candle[];
  readonly bounds: Bounds;
};

function costBreakdown({ input, params, tvlUsd, candles, bounds }: CostInput): CostBreakdown {
  const slippagePct = estimateSlippage({
    sizeUsd: params.size,
    reserveInUsd: tvlUsd,
    coefficient: input.config.costs.slippageCoefficient,
    cap: input.config.costs.slippageCap,
  });

  const swapCost = computeSwapCost({
    sizeUsd: params.size,
    swapFee: input.config.costs.swapFee,
    slippagePct,
    gasUsd: params.gasUsd,
    swappedFraction: params.swappedFraction,
  });

  const rebalanceCount = countExits(candles, bounds);

  return {
    entryCost: swapCost,
    exitCost: swapCost,
    rebalanceCount,
    rebalanceCost: computeRebalanceCost(swapCost, rebalanceCount),
  };
}
