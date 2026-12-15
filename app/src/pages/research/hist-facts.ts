/**
 * The measurements the Historical Market Analysis bands print, as values.
 *
 * ## Why these are functions and not `useMemo`s inside the panels
 *
 * Every one of them is arithmetic over the candles the bridge returned, and arithmetic that only
 * exists inside a component cannot be asserted. The composition also needs the *same* total in
 * three places — the KPI row, the insights column and the volume panel — and three copies of a
 * sum is three answers to one question, with the copy that drifts being the one nobody re-read.
 *
 * ## Why a change across a gap is still printed
 *
 * `closeChange` measures the first observed close against the last one. If hours are missing
 * between them, the change spans those hours too. That is not a defect to hide: it is exactly
 * what "the price moved this much over this window" means, and the gap count is printed beside
 * it. What would be dishonest is calling it a one-hour return, and nothing here does.
 *
 * ## Why nothing here is annualised, ranked or scored
 *
 * The design's panels are an annualised volatility, a market phase classification and a
 * correlation matrix. Each of those is a *method* — a scaling rule, a set of phase definitions, a
 * second asset measured over the same buckets — and none exists in this build. So the panels print
 * the measurements that do exist, and the ones that would need a method say so on screen. The
 * sentences those panels print live in `hist-copy.ts`; the findings column lives in
 * `hist-findings.ts`.
 */
import { formatPct } from "../../../../core/format/pct.js";
import type { Candle } from "../../../../core/types/candle.js";

/** What the observed candles traded, in USD, and which candle traded the most. */
export type VolumeTotals = {
  readonly total: number;
  readonly average: number;
  readonly max: number;
  readonly min: number;
  readonly count: number;
  /** The start of the candle with the largest volume, in Unix seconds. */
  readonly busiestTs: number;
};

/**
 * The volume figures for one window, or `null` for a window with no candle.
 *
 * `null` rather than a shape full of zeroes: a total of `$0` is a claim that the pool traded
 * nothing, and an absent series is not that claim.
 */
export function volumeTotals(candles: readonly Candle[]): VolumeTotals | null {
  if (candles.length === 0) return null;

  const volumes = candles.map((candle) => candle[5]);
  const total = volumes.reduce((sum, volume) => sum + volume, 0);
  const busiest = candles.reduce((most, candle) => (candle[5] > most[5] ? candle : most));

  return {
    total,
    average: total / volumes.length,
    max: Math.max(...volumes),
    min: Math.min(...volumes),
    count: volumes.length,
    busiestTs: busiest[0],
  };
}

/** The first and last observed close, and the change between them. */
export type CloseChange = {
  readonly first: number;
  readonly last: number;
  /** `(last - first) / first`, as a fraction of 1. */
  readonly fraction: number;
};

/**
 * The change from the window's first observed close to its last.
 *
 * `null` for fewer than two closes, and for a first close of zero — a change measured from zero
 * is a division by zero rather than a movement.
 */
export function closeChange(candles: readonly Candle[]): CloseChange | null {
  if (candles.length < 2) return null;

  const first = candles[0]![4];
  const last = candles[candles.length - 1]![4];
  if (!Number.isFinite(first) || !Number.isFinite(last) || first === 0) return null;

  return { first, last, fraction: (last - first) / first };
}

/** The closes, in reading order, for a sparkline. */
export function closePoints(candles: readonly Candle[]): readonly number[] {
  return candles.map((candle) => candle[4]);
}

/** The per-candle volumes, in reading order, for a sparkline. */
export function volumePoints(candles: readonly Candle[]): readonly number[] {
  return candles.map((candle) => candle[5]);
}

/** A bucket's start, as `YYYY-MM-DD HH:mm UTC`. */
export function stampOf(ts: number): string {
  return `${new Date(ts * 1000).toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

/**
 * A change as a signed percentage: `+42.7%`, `-3.1%`, `0.0%`.
 *
 * `formatPct` already prints the minus sign for a negative fraction, so only the plus is added
 * here. A change of exactly zero is printed unsigned: `+0.0%` reads as a rise that rounded away,
 * which is a different claim from "did not move".
 */
export function signedPct(fraction: number, digits = 1): string {
  const text = formatPct(fraction, digits);
  return fraction > 0 ? `+${text}` : text;
}
