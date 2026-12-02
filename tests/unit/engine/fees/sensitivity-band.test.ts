import { describe, it, expect } from "vitest";

import { computeFeeBand } from "../../../../core/engine/fees/sensitivity-band.js";
import type { Candle } from "../../../../core/types/candle.js";

/**
 * The band is the only fee figure allowed to reach the screen, so its ordering
 * is a correctness property rather than a presentation detail.
 *
 * ## The inversion these tests pin
 *
 * A **larger** TVL means a **smaller** share, so **less** fee. The factor order
 * and the value order are therefore reversed: `factors.low` (a thinner pool)
 * produces the **highest** fee, and `factors.high` produces the **lowest**.
 *
 * Measured with `size = $1,000`, `tvl = $100,000`, `volume = $500,000/day`,
 * `feeTier = 0.30%`, one candle fully in range:
 *
 * ```
 * tvl x 0.5  ->  share 0.01960784  ->  $29.41
 * tvl x 1.0  ->  share 0.00990099  ->  $14.85
 * tvl x 2.0  ->  share 0.00497512  ->  $ 7.46
 * ```
 *
 * If the implementation labelled the band by factor instead of sorting, `low`
 * would be `$29.41` and `high` would be `$7.46` — an inverted band on screen.
 */

const BOUNDS = { lower: 90, upper: 110 };
const FACTORS = { low: 0.5, high: 2 };

/** One candle wholly inside the range, so fractionInRange is exactly 1. */
function inRangeCandle(volumeUsd: number): Candle {
  return [1_700_000_000, 100, 105, 95, 100, volumeUsd];
}

function band(tvlUsd: number, sizeUsd = 1000, candles: readonly Candle[] = [inRangeCandle(500_000)]) {
  return computeFeeBand({
    candles,
    params: { feeTier: 0.003, sizeUsd },
    tvlUsd,
    bounds: BOUNDS,
    factors: FACTORS,
  });
}

describe("the inversion — a thinner pool pays more", () => {
  it("puts the tvl x 0.5 fee at the top of the band", () => {
    const result = band(100_000);

    // Measured values, to two decimals.
    expect(result.high).toBeCloseTo(29.411765, 4);
    expect(result.mid).toBeCloseTo(14.851485, 4);
    expect(result.low).toBeCloseTo(7.462687, 4);
  });

  it("halving TVL raises the fee above the mid case", () => {
    const result = band(100_000);

    expect(result.high).toBeGreaterThan(result.mid);
  });

  it("doubling TVL lowers the fee below the mid case", () => {
    const result = band(100_000);

    expect(result.low).toBeLessThan(result.mid);
  });

  it("pairs each TVL assumption with the fee it produced", () => {
    // The keys name the end of the **fee band**, not the size of the TVL. Because
    // a larger TVL pays less, `tvlAssumed.low` is the **highest** TVL. Reading
    // `tvlAssumed.low` as "the low TVL" would pair every fee with the wrong pool.
    const result = band(100_000);

    expect(result.tvlAssumed.mid).toBe(100_000);
    expect(result.tvlAssumed.high).toBe(50_000);
    expect(result.tvlAssumed.low).toBe(200_000);
  });

  it("keeps the TVL assumptions descending as the fees ascend", () => {
    for (const tvl of [1, 1_000, 100_000, 1e7]) {
      const result = band(tvl);

      expect(result.tvlAssumed.low).toBeGreaterThanOrEqual(result.tvlAssumed.mid);
      expect(result.tvlAssumed.mid).toBeGreaterThanOrEqual(result.tvlAssumed.high);
    }
  });

  it("would be inverted if the band were labelled by factor order", () => {
    // Guards the specific mistake: factors.low produces the largest fee.
    const result = band(100_000);
    const atLowFactor = computeFeeBand({
      candles: [inRangeCandle(500_000)],
      params: { feeTier: 0.003, sizeUsd: 1000 },
      tvlUsd: 100_000 * FACTORS.low,
      bounds: BOUNDS,
      factors: { low: 1, high: 1 },
    });

    expect(atLowFactor.mid).toBeCloseTo(result.high, 10);
  });
});

describe("ordering always holds", () => {
  it("keeps low <= mid <= high across a wide range of TVLs and sizes", () => {
    for (const tvl of [0, 1, 1_000, 100_000, 1e7]) {
      for (const size of [10, 1000, 1_000_000]) {
        const result = band(tvl, size);

        expect(result.low).toBeLessThanOrEqual(result.mid);
        expect(result.mid).toBeLessThanOrEqual(result.high);
      }
    }
  });

  it("keeps the TVL assumptions descending as the fees ascend", () => {
    // `tvlAssumed` is ordered by the **fee**, so with distinct fees the highest
    // TVL sits at `low` and the lowest at `high`.
    for (const tvl of [1, 1_000, 100_000, 1e7]) {
      const result = band(tvl);

      expect(result.tvlAssumed.low).toBeGreaterThanOrEqual(result.tvlAssumed.mid);
      expect(result.tvlAssumed.mid).toBeGreaterThanOrEqual(result.tvlAssumed.high);
    }
  });

  it("falls back to factor order when every fee ties", () => {
    // With no volume all three fees are 0, so the sort is stable and the TVL
    // assumptions stay in factor order. The ordering above is therefore a
    // property of distinct fees, not an invariant of the type — worth knowing
    // before anyone reads `tvlAssumed.low` as "the high TVL" unconditionally.
    const result = band(100_000, 1000, [inRangeCandle(0)]);

    expect(result.tvlAssumed.low).toBeLessThan(result.tvlAssumed.mid);
  });

  it("holds even if the caller swaps the factors", () => {
    // Nothing in the contract says factors.low < factors.high. Sorting means the
    // band is still correct if they arrive the other way round.
    const swapped = computeFeeBand({
      candles: [inRangeCandle(500_000)],
      params: { feeTier: 0.003, sizeUsd: 1000 },
      tvlUsd: 100_000,
      bounds: BOUNDS,
      factors: { low: 2, high: 0.5 },
    });

    expect(swapped.low).toBeLessThanOrEqual(swapped.mid);
    expect(swapped.mid).toBeLessThanOrEqual(swapped.high);
    expect(swapped.low).toBeCloseTo(band(100_000).low, 10);
    expect(swapped.high).toBeCloseTo(band(100_000).high, 10);
  });
});

describe("an empty pool collapses the band", () => {
  it("returns three equal values when tvlUsd is 0", () => {
    // Share is 1 under every assumption because the pool is empty.
    const result = band(0);

    expect(result.low).toBe(result.mid);
    expect(result.mid).toBe(result.high);
  });

  it("returns zero for all three when there is no volume", () => {
    const result = band(100_000, 1000, [inRangeCandle(0)]);

    expect(result.low).toBe(0);
    expect(result.mid).toBe(0);
    expect(result.high).toBe(0);
  });
});

describe("how wide the band is", () => {
  it("narrows as the position grows relative to the pool", () => {
    // A position that dominates the pool has a share near 1 under every
    // assumption, so the band collapses. Measured ratios at size 1000:
    // tvl 100 -> 1.14, tvl 10_000 -> 3.50, tvl 1e6 -> 3.99.
    const ratios = [100, 10_000, 1_000_000].map((tvl) => {
      const result = band(tvl);
      return result.high / result.low;
    });

    for (let index = 1; index < ratios.length; index += 1) {
      expect(ratios[index]!).toBeGreaterThan(ratios[index - 1]!);
    }
  });

  it("never exceeds highFactor / lowFactor", () => {
    for (const tvl of [1, 1_000, 1e6, 1e9]) {
      const result = band(tvl);
      expect(result.high / result.low).toBeLessThanOrEqual(FACTORS.high / FACTORS.low + 1e-9);
    }
  });
});

describe("the band is built from the whole series", () => {
  it("totals every day, not one day", () => {
    const oneDay = band(100_000, 1000, [inRangeCandle(500_000)]);
    const tenDays = band(
      100_000,
      1000,
      Array.from({ length: 10 }, () => inRangeCandle(500_000)),
    );

    expect(tenDays.mid).toBeCloseTo(oneDay.mid * 10, 8);
  });

  it("is exactly zero when the price never enters the range", () => {
    const outside: Candle = [1_700_000_000, 500, 600, 500, 600, 1e6];
    const result = band(100_000, 1000, [outside, outside]);

    expect(result.low).toBe(0);
    expect(result.mid).toBe(0);
    expect(result.high).toBe(0);
  });
});

describe("invalid input throws", () => {
  it("rejects a negative TVL", () => {
    expect(() => band(-1)).toThrow(/tvlUsd/);
  });

  it("rejects a non-positive size", () => {
    expect(() => band(100_000, 0)).toThrow(/sizeUsd/);
  });

  it("rejects a non-positive factor", () => {
    expect(() =>
      computeFeeBand({
        candles: [inRangeCandle(500_000)],
        params: { feeTier: 0.003, sizeUsd: 1000 },
        tvlUsd: 100_000,
        bounds: BOUNDS,
        factors: { low: 0, high: 2 },
      }),
    ).toThrow(/factors.low/);
  });
});
