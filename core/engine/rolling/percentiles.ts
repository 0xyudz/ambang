/**
 * Turns a list of entry outcomes into the numbers the UI leads with.
 *
 * The distribution is the honest counter to APR: APR is one number from one path,
 * this is the spread of outcomes across every path that was available. The number
 * that matters most is `p5` — "if this goes badly, here is where I land" — not the
 * best case.
 *
 * ## Interpolation method, stated so the methodology page can repeat it
 *
 * Ranks are interpolated linearly with `h = (n - 1) * p`, then `sorted[floor(h)]`
 * blended toward `sorted[ceil(h)]` by the fractional part. This is the definition
 * used by NumPy's default `percentile(..., method="linear")`, by R's
 * `quantile(type = 7)`, and by Excel's `PERCENTILE.INC`; all three agree on every
 * value, and the tests pin a hand-computed case rather than trusting any of them.
 *
 * Nearest-rank would be wrong here. On 100 samples it answers "the 5th value" and
 * throws away the fact that the 5th and 6th are both plausible; linear
 * interpolation reports the point the rank actually falls at.
 *
 * ## Empty is null, not zero
 *
 * A distribution over zero samples has no median, no p5 and no win rate. Typing
 * those as `number` would force a `0` somewhere, and a `0` renders as a real
 * measurement. They are `number | null` so the UI must handle "unknown" and draw
 * an em dash.
 */
import type { EntryOutcome } from "./outcomes.js";

export type Distribution = {
  readonly count: number;
  /** Entries that could not be simulated. Passed through, never folded into count. */
  readonly failures: number;
  /** `count(netUsd > 0) / count`. Zero is not a win. */
  readonly winRate: number | null;
  readonly median: number | null;
  /** The "if this goes badly" number. The UI leads with it. */
  readonly p5: number | null;
  readonly p95: number | null;
  readonly worst: number | null;
  readonly best: number | null;
};

export function summarizeOutcomes(
  outcomes: readonly EntryOutcome[],
  failures: number,
): Distribution {
  // `map` then `sort` on the copy: sorting `outcomes` in place would reorder the
  // caller's array and change the order the chart draws.
  const nets = outcomes.map((outcome) => outcome.netUsd).sort((left, right) => left - right);

  if (nets.length === 0) {
    return {
      count: 0,
      failures,
      winRate: null,
      median: null,
      p5: null,
      p95: null,
      worst: null,
      best: null,
    };
  }

  return {
    count: nets.length,
    failures,
    winRate: countWins(nets) / nets.length,
    median: percentile(nets, 0.5),
    p5: percentile(nets, 0.05),
    p95: percentile(nets, 0.95),
    worst: nets[0]!,
    best: nets[nets.length - 1]!,
  };
}

function countWins(sortedNets: readonly number[]): number {
  return sortedNets.filter((net) => net > 0).length;
}

/**
 * Linear interpolation between ranks, on an already-sorted array.
 *
 * `h = (n - 1) * p`. With 1..100 and p = 0.05: h = 4.95, so the answer is between
 * the 5th and 6th values, 5 and 6, at 95% of the way: 5.95.
 */
function percentile(sorted: readonly number[], p: number): number {
  const h = (sorted.length - 1) * p;
  const lower = Math.floor(h);
  const upper = Math.ceil(h);

  if (lower === upper) return sorted[lower]!;

  return sorted[lower]! + (h - lower) * (sorted[upper]! - sorted[lower]!);
}
