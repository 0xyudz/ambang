/**
 * The daily rows the chart draws, built from the sliced window.
 *
 * Every row is measured from the **entry price** to that day's close, so the
 * series answers one question repeatedly: "what would this position be worth by
 * now?". Measuring day-to-day instead would make the chart a picture of price
 * changes rather than of the position.
 *
 * Impermanent loss is computed with the same model the summary uses. A row that
 * silently switched to the constant-product formula would disagree with the
 * headline number, and the disagreement would be largest exactly where it
 * matters: a tight range.
 */
import { concentratedIl, holdValueAt } from "./il/concentrated.js";
import { constantProductIl } from "./il/constant-product.js";
import type { RequestedModel } from "./il/select-model.js";
import { fractionInRange } from "./range/fraction-in-range.js";
import type { Bounds } from "./range/bounds.js";
import type { Candle } from "../types/candle.js";
import type { DailyRow } from "../types/simulate-io.js";
import type { DailyFeeBand } from "./fees/sensitivity-band.js";

export type BuildSeriesInput = {
  readonly candles: readonly Candle[];
  readonly bounds: Bounds;
  readonly model: RequestedModel;
  readonly entryPrice: number;
  readonly sizeUsd: number;
  readonly feeDaily: readonly DailyFeeBand[];
};

export function buildDailyRows(input: BuildSeriesInput): readonly DailyRow[] {
  const rows: DailyRow[] = [];
  let cumulativeFeeMid = 0;

  for (const [index, candle] of input.candles.entries()) {
    const close = candle[4];
    const ilPct = ilAt(input, close);
    const fee = input.feeDaily[index] ?? { low: 0, mid: 0, high: 0 };
    cumulativeFeeMid += fee.mid;

    rows.push({
      t: candle[0],
      close,
      fractionInRange: fractionInRange(candle, input.bounds),
      feeLow: fee.low,
      feeMid: fee.mid,
      feeHigh: fee.high,
      cumulativeFeeMid,
      ilPct,
      valueUsd: input.sizeUsd * (1 + ilPct),
    });
  }

  return rows;
}

/**
 * The same IL function the summary uses, so the last row and the headline agree.
 *
 * `entryPrice === close` returns exactly 0 through both functions, so no special
 * case is needed here — but the CLMM function still has to be called with the
 * real bounds, because a position entered outside its range has no value at all.
 */
function ilAt(input: BuildSeriesInput, close: number): number {
  if (input.model === "clmm") {
    return concentratedIl(
      { lower: input.bounds.lower, upper: input.bounds.upper, sizeUsd: input.sizeUsd },
      input.entryPrice,
      close,
    );
  }

  return constantProductIl(input.entryPrice, close);
}

/**
 * What the entry composition would be worth if simply held, at the final price.
 *
 * For a constant-product position there is no range, so "the entry composition"
 * is the two-token mix implied by the price at entry. The concentrated module
 * owns that calculation for CLMM; this mirrors it with the same convention.
 */
export type HoldValueInput = {
  readonly model: RequestedModel;
  readonly bounds: Bounds;
  readonly entryPrice: number;
  readonly finalPrice: number;
  readonly sizeUsd: number;
};

export function holdValue(input: HoldValueInput): number {
  if (input.model === "clmm") {
    return holdValueAt(
      { lower: input.bounds.lower, upper: input.bounds.upper, sizeUsd: input.sizeUsd },
      input.entryPrice,
      input.finalPrice,
    );
  }

  // A constant-product position holds equal value in both tokens at entry, so
  // half the position tracks the price and half stays put.
  return input.sizeUsd * (0.5 + (0.5 * input.finalPrice) / input.entryPrice);
}
