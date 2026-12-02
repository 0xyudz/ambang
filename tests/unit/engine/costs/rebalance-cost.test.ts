import { describe, it, expect } from "vitest";

import { computeRebalanceCost } from "../../../../core/engine/costs/rebalance-cost.js";
import { computeSwapCost } from "../../../../core/engine/costs/swap-cost.js";
import { computeFeeSeries } from "../../../../core/engine/fees/daily-fee.js";
import { shareOfPool } from "../../../../core/engine/fees/share-of-pool.js";
import { constantProductIl } from "../../../../core/engine/il/constant-product.js";
import { computeBounds } from "../../../../core/engine/range/bounds.js";
import { countExits } from "../../../../core/engine/range/exit-count.js";
import type { Candle } from "../../../../core/types/candle.js";

/**
 * Test 7: **costs flip the net sign on a low-volume pool.**
 *
 * The scenario is built from the real session 9–11 modules, not from invented
 * numbers, so the arithmetic below is reproducible by anyone reading this file.
 *
 * ## The scenario
 *
 * ```
 * position      $1,000          swap fee      0.25%
 * pool TVL      $50,000         slippage      0.10% (estimate)
 * volume        $10,000/day     gas           $0.02
 * range         ±1%  -> [99, 101]
 * window        30 days
 * ```
 *
 * The price closes at 100, leaves to 105, and returns three times. Each departure
 * is one exit, and each exit costs one rebalance.
 *
 * ## The arithmetic, on one line each
 *
 * ```
 * share        = 1000 / (50000 + 1000)                = 0.0196078431
 * fee total    = 30 days of volume x tier x share x fractionInRange
 *              = 8.8235294118
 * IL           = |constantProductIl(100, 105)| x 1000
 *              = |−0.0002974862| x 1000              = 0.2974862478
 * entry        = 1000 x (0.0025 x 0.5 + 0.001) + 0.02 = 2.27
 * exit         = same function                        = 2.27
 * rebalances   = countExits(...)                      = 3
 * rebal cost   = 2.27 x 2 x 3                         = 13.62
 * ```
 *
 * ```
 * net without costs = 8.8235294118 - 0.2974862478                     =  8.5260431639
 * net with costs    = 8.8235294118 - 0.2974862478 - 2.27 - 2.27 - 13.62 = -9.6339568361
 * ```
 *
 * The fee clears the impermanent loss on its own and does not come close to
 * clearing the trading costs. That is the product's central claim, and it is why
 * the cost model is not optional polish.
 */

const SIZE = 1000;
const TVL = 50_000;
const VOLUME = 10_000;
const FEE_TIER = 0.0025;
const SWAP_FEE = 0.0025;
const SLIPPAGE_PCT = 0.001;
const GAS_USD = 0.02;
const DAYS = 30;

const BOUNDS = computeBounds(100, 1);

/**
 * 30 closes: three departures from the range and three returns.
 *
 * In/out is decided by the close, so the 105 blocks are the days the position is
 * out. Three transitions from inside to outside, hence three exits.
 */
const CLOSES: readonly number[] = [
  ...Array<number>(5).fill(100),
  105, 105, 105, 105, 105,
  ...Array<number>(5).fill(100),
  105, 105, 105, 105, 105,
  ...Array<number>(5).fill(100),
  105, 105, 105, 105, 105,
];

function buildCandles(): readonly Candle[] {
  return CLOSES.map((close, index) => [
    1_700_000_000 + index * 86_400,
    close,
    Math.max(close, 100),
    Math.min(close, 100),
    close,
    VOLUME,
  ]);
}

describe("the scenario is what the test says it is", () => {
  it("has 30 candles and 3 exits", () => {
    const candles = buildCandles();

    expect(candles).toHaveLength(DAYS);
    expect(countExits(candles, BOUNDS)).toBe(3);
  });

  it("exits because the close leaves, not because the wick does", () => {
    // The candles are constructed with high = max(close, 100) and low = min(...),
    // so the only thing that can put the price outside [99, 101] is the close.
    const candles = buildCandles();
    const outsideCloses = candles.filter((candle) => candle[4] > 101 || candle[4] < 99);

    expect(outsideCloses).toHaveLength(15);
  });
});

describe("test 7 — costs flip the net sign on a low-volume pool", () => {
  it("is positive without costs and negative with them", () => {
    const candles = buildCandles();
    const share = shareOfPool(SIZE, TVL);

    const fee = computeFeeSeries(candles, { feeTier: FEE_TIER, share }, BOUNDS).total;
    const ilUsd = Math.abs(constantProductIl(100, 105)) * SIZE;

    const swapCost = computeSwapCost({
      sizeUsd: SIZE,
      swapFee: SWAP_FEE,
      slippagePct: SLIPPAGE_PCT,
      gasUsd: GAS_USD,
      swappedFraction: 0.5,
    });
    const rebalanceCount = countExits(candles, BOUNDS);
    const rebalanceCost = computeRebalanceCost(swapCost, rebalanceCount);

    const netWithoutCosts = fee - ilUsd;
    const netWithCosts = fee - ilUsd - swapCost - swapCost - rebalanceCost;

    // Assert the sign change, not the magnitude.
    expect(netWithoutCosts).toBeGreaterThan(0);
    expect(netWithCosts).toBeLessThan(0);
  });

  it("matches the hand-computed values in the header", () => {
    const candles = buildCandles();
    const share = shareOfPool(SIZE, TVL);
    const fee = computeFeeSeries(candles, { feeTier: FEE_TIER, share }, BOUNDS).total;
    const ilUsd = Math.abs(constantProductIl(100, 105)) * SIZE;
    const swapCost = computeSwapCost({
      sizeUsd: SIZE,
      swapFee: SWAP_FEE,
      slippagePct: SLIPPAGE_PCT,
      gasUsd: GAS_USD,
      swappedFraction: 0.5,
    });
    const rebalanceCost = computeRebalanceCost(swapCost, 3);

    expect(share).toBeCloseTo(0.0196078431, 10);
    expect(fee).toBeCloseTo(8.8235294118, 8);
    expect(ilUsd).toBeCloseTo(0.2974862478, 8);
    expect(swapCost).toBeCloseTo(2.27, 10);
    expect(rebalanceCost).toBeCloseTo(13.62, 10);

    expect(fee - ilUsd).toBeCloseTo(8.5260431639, 8);
    expect(fee - ilUsd - swapCost - swapCost - rebalanceCost).toBeCloseTo(-9.6339568361, 8);
  });

  it("the rebalance cost alone is larger than the fee", () => {
    // The headline: 13.62 of rebalances against 8.82 of fees. Even before entry
    // and exit, the position could not have paid for its own rebalancing.
    const candles = buildCandles();
    const share = shareOfPool(SIZE, TVL);
    const fee = computeFeeSeries(candles, { feeTier: FEE_TIER, share }, BOUNDS).total;
    const swapCost = computeSwapCost({
      sizeUsd: SIZE,
      swapFee: SWAP_FEE,
      slippagePct: SLIPPAGE_PCT,
      gasUsd: GAS_USD,
      swappedFraction: 0.5,
    });

    expect(computeRebalanceCost(swapCost, 3)).toBeGreaterThan(fee);
  });
});

describe("computeRebalanceCost", () => {
  it("charges two swap costs per rebalance", () => {
    expect(computeRebalanceCost(2.27, 1)).toBeCloseTo(4.54, 10);
  });

  it("multiplies by the count", () => {
    expect(computeRebalanceCost(2.27, 3)).toBeCloseTo(13.62, 10);
  });

  it("is zero for zero rebalances", () => {
    // A position that never leaves its range pays no rebalance cost at all.
    expect(computeRebalanceCost(2.27, 0)).toBe(0);
  });

  it("is zero when the swap cost is zero", () => {
    expect(computeRebalanceCost(0, 5)).toBe(0);
  });

  it("scales linearly in both arguments", () => {
    expect(computeRebalanceCost(1, 2)).toBe(4);
    expect(computeRebalanceCost(2, 2)).toBe(8);
    expect(computeRebalanceCost(1, 4)).toBe(8);
  });

  it("rejects negative inputs", () => {
    expect(() => computeRebalanceCost(-1, 1)).toThrow(/swapCost/);
    expect(() => computeRebalanceCost(1, -1)).toThrow(/rebalanceCount/);
  });

  it("rejects non-finite inputs", () => {
    expect(() => computeRebalanceCost(Number.NaN, 1)).toThrow(RangeError);
    expect(() => computeRebalanceCost(1, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("accepts a fractional count without rounding it", () => {
    // Not a realistic input, but the function must not silently floor it: a
    // caller that passes 2.5 has a bug and should see it in the output.
    expect(computeRebalanceCost(1, 2.5)).toBe(5);
  });
});
