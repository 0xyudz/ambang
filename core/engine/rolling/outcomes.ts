/**
 * One simulation per possible entry date, and an honest count of the ones that
 * could not run.
 *
 * ## Failures are returned, never dropped
 *
 * A failing entry is not noise. Bad windows cluster in weird markets — the exact
 * periods where a range is most likely to break — so silently dropping them
 * biases the distribution upward and makes the range look safer than it is. The
 * return type carries the failures, so the caller can say "57 of 60 dates could
 * not be simulated" and the count cannot be forgotten.
 *
 * ## Caller mistakes throw; market outcomes are collected
 *
 * There are two different kinds of bad entry, and conflating them would hide a
 * bug behind a plausible-looking failure count:
 *
 * - An entry date with no full window in this snapshot is a **caller mistake**.
 *   It throws before any simulation runs, because the date should have come from
 *   `enumerateEntryDates` and a count of "40 failures" would look like a market
 *   result instead of a programming error.
 * - A window that exists but that `simulate` refuses — a zero-price candle, for
 *   instance — is a **market outcome**. It is collected, with its reason.
 */
import { simulate } from "../simulate.js";
import { requireRun } from "../gate/require-run.js";
import { assertHorizonDays } from "./entry-dates.js";
import type { Candle } from "../../types/candle.js";
import type { RunGate } from "../../types/authorization.js";
import type { SimulateInput } from "../../types/simulate-io.js";

export type EntryOutcome = {
  readonly entryTs: number;
  readonly netUsd: number;
  readonly netPct: number;
  readonly exitCount: number;
  readonly timeInRange: number;
};

export type EntryFailure = {
  readonly entryTs: number;
  /** The error message, kept so the caller can show why an entry was skipped. */
  readonly reason: string;
};

export type OutcomesResult = {
  readonly outcomes: readonly EntryOutcome[];
  readonly failures: readonly EntryFailure[];
};

export function computeOutcomes(
  base: SimulateInput,
  entryDates: readonly number[],
  horizonDays: number,
  gate: RunGate,
): OutcomesResult {
  // The precondition, before the horizon check and before any start index is
  // resolved. A refused gate means there is no authorized run to enumerate windows
  // for, so the count of entry dates would describe a distribution that may not be
  // built.
  requireRun(gate);
  assertHorizonDays(horizonDays);

  // Resolve every start index first. A missing window is a caller mistake and must
  // not be absorbed into the failure count, which would look like a market result.
  const starts = entryDates.map((entryTs) => startOf(base.candles, entryTs, horizonDays));

  const outcomes: EntryOutcome[] = [];
  const failures: EntryFailure[] = [];

  for (const [position, entryTs] of entryDates.entries()) {
    try {
      outcomes.push(outcomeAt(base, entryTs, starts[position]!, horizonDays));
    } catch (error) {
      failures.push({ entryTs, reason: describe(error) });
    }
  }

  return { outcomes, failures };
}

function startOf(
  candles: readonly Candle[],
  entryTs: number,
  horizonDays: number,
): number {
  const index = candles.findIndex((candle) => candle[0] === entryTs);

  if (index === -1 || index + horizonDays > candles.length) {
    throw new RangeError(
      `computeOutcomes: entry ${entryTs} has no ${horizonDays}-day window in this snapshot.`,
    );
  }

  return index;
}

function outcomeAt(
  base: SimulateInput,
  entryTs: number,
  start: number,
  horizonDays: number,
): EntryOutcome {
  // The window starts at the entry candle and is exactly `horizonDays` long, so
  // `simulate` slices all of it and the entry price is this candle's close.
  const window = base.candles.slice(start, start + horizonDays);
  const { summary } = simulate({
    ...base,
    candles: window,
    params: { ...base.params, lookbackDays: horizonDays },
  });

  return {
    entryTs,
    netUsd: summary.netUsd,
    netPct: summary.netPct,
    exitCount: summary.exitCount,
    timeInRange: requireTimeInRange(summary.timeInRange, entryTs),
  };
}

/**
 * Narrows `number | null` to `number`.
 *
 * `timeInRange` is null only for an empty series, and `startOf` guarantees a
 * non-empty window. TypeScript cannot see across the module boundary, so this
 * converts the invariant into a loud failure rather than a `?? 0` — a zero would
 * claim the position was never in range when the truth is that it was not
 * measured.
 */
function requireTimeInRange(value: number | null, entryTs: number): number {
  if (value !== null) return value;

  throw new RangeError(
    `computeOutcomes: entry ${entryTs} produced an empty series, so timeInRange is unknown.`,
  );
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
