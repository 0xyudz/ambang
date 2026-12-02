/**
 * Which entry dates the snapshot can actually support.
 *
 * A rolling distribution is only evidence if it has enough samples. One backtest
 * is a story; forty-seven of sixty possible entry dates is a claim a reader can
 * weigh. So this returns every date that has a full horizon ahead of it, and
 * throws when there are too few — a distribution over four samples is not a
 * distribution, and presenting it as one would be dishonest.
 *
 * ## "A full horizon" means the window starts at the entry candle
 *
 * The prose says "every candle that has at least `horizonDays` candles after it".
 * Taken literally that needs `horizonDays + 1` candles, with the entry excluded
 * from its own horizon. That cannot be what is meant here: `computeOutcomes`
 * slices `[entry, entry + horizonDays)`, so the window **includes** the entry
 * candle, and it is the entry candle's close that becomes the entry price.
 *
 * Handing `simulate` a 31-candle window with `lookbackDays: 30` would make it
 * slice the last 30 and drop the entry entirely — the position would be opened on
 * day 1 and the whole distribution would be off by one. So the rule is the one
 * the window itself needs: `index + horizonDays <= candles.length`.
 */
import type { Candle } from "../../types/candle.js";

/** Shared with `computeOutcomes`, so both modules agree on what a horizon is. */
export function assertHorizonDays(horizonDays: number): void {
  if (Number.isInteger(horizonDays) && horizonDays > 0) return;

  throw new RangeError(`horizonDays must be a positive integer, got ${String(horizonDays)}.`);
}

export function enumerateEntryDates(
  candles: readonly Candle[],
  horizonDays: number,
  minEntryDates: number,
): readonly number[] {
  assertHorizonDays(horizonDays);
  assertMinEntryDates(minEntryDates);

  const dates: number[] = [];
  let lastTimestamp = Number.NEGATIVE_INFINITY;

  for (let index = 0; index + horizonDays <= candles.length; index += 1) {
    const timestamp = candles[index]![0];

    // A duplicate timestamp is the same window, so it would be the same sample
    // counted twice. Candles are expected in ascending order; this only catches
    // the adjacent case, which is the one a paginated fetch can produce.
    if (timestamp === lastTimestamp) continue;

    dates.push(timestamp);
    lastTimestamp = timestamp;
  }

  if (dates.length < minEntryDates) {
    throw new RangeError(
      `Need at least ${minEntryDates} entry dates with a ${horizonDays}-day horizon; ` +
        `the snapshot supports ${dates.length}.`,
    );
  }

  return dates;
}

function assertMinEntryDates(minEntryDates: number): void {
  if (Number.isInteger(minEntryDates) && minEntryDates >= 0) return;

  throw new RangeError(
    `minEntryDates must be a non-negative integer, got ${String(minEntryDates)}.`,
  );
}
