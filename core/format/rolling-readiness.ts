/**
 * Whether a snapshot can support a rolling distribution, and why not when it cannot.
 *
 * ## Why this does not just call `enumerateEntryDates` and let it throw
 *
 * `enumerateEntryDates` refuses fewer than `minEntryDates` samples, which is the
 * right rule — a distribution over four dates is a story, not evidence. But it
 * refuses by throwing, and the caller here is a render path: a throw unmounts the
 * page, and the user sees a blank screen where the honest answer is "this snapshot
 * holds 9 entry dates and a distribution needs 10".
 *
 * So the count comes from the same function, called with a floor of zero, and the
 * comparison against the minimum happens here where a sentence can be written. One
 * implementation of "how many windows does this snapshot support"; this module adds
 * only the wording.
 *
 * A bad horizon still throws, because a non-positive horizon is a config bug rather
 * than a property of the data, and hiding it behind a friendly sentence would let a
 * broken config ship.
 */
import { enumerateEntryDates } from "../engine/rolling/entry-dates.js";
import type { Candle } from "../types/candle.js";

export type RollingReadiness =
  | { readonly ok: true; readonly entryDates: readonly number[] }
  | { readonly ok: false; readonly reason: string };

export function rollingReadiness(
  candles: readonly Candle[],
  horizonDays: number,
  minEntryDates: number,
): RollingReadiness {
  assertFloor(minEntryDates);

  // Zero floor: `enumerateEntryDates` still validates the horizon, but never
  // rejects the snapshot for being short, so the count survives to the sentence.
  const entryDates = enumerateEntryDates(candles, horizonDays, 0);
  if (entryDates.length >= minEntryDates) return { ok: true, entryDates };

  return {
    ok: false,
    reason: shortReason(candles.length, horizonDays, entryDates.length, minEntryDates),
  };
}

/**
 * A floor below zero is a config bug, not a property of the data.
 *
 * Without this, `minEntryDates: -1` would compare true against every snapshot and
 * declare a series with no entry dates ready — which is the blank screen this module
 * exists to prevent, arriving by a different route. It throws for the same reason a
 * bad horizon throws: a broken config should not be dressed up as a short snapshot.
 */
function assertFloor(minEntryDates: number): void {
  if (Number.isInteger(minEntryDates) && minEntryDates >= 0) return;

  throw new RangeError(
    `rollingReadiness: minEntryDates must be a non-negative integer, got ${String(minEntryDates)}.`,
  );
}

/**
 * The sentence names all four numbers, because each one is something the reader
 * could act on: the snapshot's depth, the horizon being asked for, the entry dates
 * that leaves, and the floor the product requires.
 */
function shortReason(
  availableDays: number,
  horizonDays: number,
  entryDates: number,
  minEntryDates: number,
): string {
  if (entryDates === 0) {
    return (
      `This snapshot holds ${availableDays} days and the rolling window is ${horizonDays} days, ` +
      "so there is no entry date with a full horizon ahead of it."
    );
  }

  return (
    `This snapshot holds ${availableDays} days, which leaves ${entryDates} entry dates ` +
    `with a ${horizonDays}-day horizon. A distribution needs at least ${minEntryDates}.`
  );
}
