/**
 * When the position pays for itself, if it ever does.
 *
 * The threshold is `|IL| + entry + exit`. Rebalance costs are deliberately
 * **excluded**: "when does this position pay for itself" is about the fixed cost
 * of getting in and out, and folding a variable number of rebalances into the
 * threshold would let a position reach break-even earlier by having already lost
 * more money. The two questions are different and the UI shows both.
 *
 * The return is the **index** of the first day the cumulative fee covered the
 * threshold, so the UI can say "cost threshold 34 days". `null` when it never does,
 * which is not the same as day 0 and must never render as a number.
 */

/** Running total of a daily series. Index `i` holds the sum through day `i`. */
export function cumulativeFeeByDay(daily: readonly number[]): readonly number[] {
  const cumulative: number[] = [];
  let running = 0;

  for (const value of daily) {
    running += value;
    cumulative.push(running);
  }

  return cumulative;
}

/**
 * First index where the cumulative total reaches `target`, or `null`.
 *
 * A zero target returns day `0` only if there is at least one day; an empty
 * series has no day to point at and returns `null`. That distinction matters
 * because a position with no IL and no costs is at break-even before it starts,
 * and reporting "day 0" for an empty window would be a claim about a window that
 * does not exist.
 */
export function findBreakEvenDay(
  cumulative: readonly number[],
  target: number,
): number | null {
  if (cumulative.length === 0) return null;

  for (const [index, value] of cumulative.entries()) {
    if (value >= target) return index;
  }

  return null;
}
