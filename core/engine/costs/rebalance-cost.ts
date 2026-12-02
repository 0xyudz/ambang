/**
 * What it costs to put a position back into range, `rebalanceCount` times.
 *
 * ```
 * cost = swapCost * 2 * rebalanceCount
 * ```
 *
 * Each rebalance is an exit followed by an entry, so it pays two swap costs. The
 * `2` is not a fudge factor: exiting the out-of-range position and opening the new
 * one are two separate transactions with two separate gas payments and two
 * separate price impacts.
 *
 * ## `rebalanceCount` counts decisions, not days
 *
 * This is the number `countExits` produces: the number of times the price left the
 * range and the position was rebalanced. It is **not** the number of days the price
 * spent outside.
 *
 * `docs/brief/03-engine.md` §6 says "`rebalanceCount` is the number of days price
 * exited the range during the simulation", which reads as a day count. A position
 * that leaves once and stays out for 30 days would then be charged 60 swap costs
 * for one decision, and every wide range would look catastrophic. The engine uses
 * the transition count, because a rebalance is an action taken once, not a cost
 * that accrues daily.
 *
 * ## Why the count is multiplied, not averaged
 *
 * Costs are additive and certain, while the fee that pays for them is uncertain
 * and already presented as a band. Multiplying the certain cost by the count keeps
 * that asymmetry visible: three rebalances is three times the cost, full stop.
 */
export function computeRebalanceCost(swapCost: number, rebalanceCount: number): number {
  if (!Number.isFinite(swapCost) || swapCost < 0) {
    throw new RangeError(
      `computeRebalanceCost: swapCost must be a non-negative finite number, got ${String(swapCost)}.`,
    );
  }

  if (!Number.isFinite(rebalanceCount) || rebalanceCount < 0) {
    throw new RangeError(
      `computeRebalanceCost: rebalanceCount must be a non-negative finite number, ` +
        `got ${String(rebalanceCount)}.`,
    );
  }

  return swapCost * 2 * rebalanceCount;
}
