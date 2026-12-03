/**
 * The rolling distribution's sentences, each one a count of something measured.
 *
 * ## Why the counts are recounted here
 *
 * `summarizeOutcomes` reports a `winRate` as a fraction, and a fraction cannot say
 * "133 of 187". Recovering the integer with `winRate * count` is a float round
 * trip that happens to work at these magnitudes and would silently stop working at
 * larger ones. So the win count is taken from the outcomes themselves, with the
 * same rule the summary uses: strictly above zero, because a break-even entry is
 * not a win.
 *
 * ## Why failures get their own sentence
 *
 * `computeOutcomes` returns failures instead of dropping them, because bad windows
 * cluster in the markets where a range is most likely to break — dropping them
 * biases the distribution upward. That only pays off if the count reaches the
 * screen, so it does, in a sentence that also carries the first reason. A reader
 * who sees "3 of 190 could not be simulated" can weigh the other 187; a reader who
 * sees only the 187 cannot.
 */
import type { EntryFailure, EntryOutcome } from "../engine/rolling/outcomes.js";

/**
 * The disclaimer, as a constant rather than page copy.
 *
 * It is the one sentence on this screen that must never be edited for tone, and
 * putting it beside the numbers it qualifies means a test can assert it is on the
 * page instead of trusting a reviewer to notice its absence.
 */
export const ROLLING_DISCLAIMER =
  "This distribution is not a backtest of a strategy. It is the spread of outcomes " +
  "for one fixed range, entered on every date the snapshot can support.";

export type RollingFinding = {
  /** `null` when nothing was measured, because "0 of 0" is not a result. */
  readonly wins: string | null;
  /** How many entries could not run, or that none failed. */
  readonly failures: string;
  /** Present only when every measured entry lost money. Never softened. */
  readonly allNegative: string | null;
};

export function rollingFinding(input: {
  readonly outcomes: readonly EntryOutcome[];
  readonly failures: readonly EntryFailure[];
}): RollingFinding {
  return {
    wins: winsSentence(input.outcomes),
    failures: failuresSentence(input.outcomes.length, input.failures),
    allNegative: allNegativeSentence(input.outcomes),
  };
}

/** Strictly positive, matching `summarizeOutcomes`: a break-even entry is not a win. */
function winsSentence(outcomes: readonly EntryOutcome[]): string | null {
  if (outcomes.length === 0) return null;

  const wins = outcomes.filter((outcome) => outcome.netUsd > 0).length;
  return `Entering on ${wins} of ${outcomes.length} dates produced a positive net.`;
}

function failuresSentence(count: number, failures: readonly EntryFailure[]): string {
  if (failures.length === 0) {
    return `Every one of the ${count} entry dates could be simulated.`;
  }

  const total = count + failures.length;
  const first = failures[0]!;

  return (
    `${failures.length} of ${total} entry dates could not be simulated. ` +
    `The first one failed because: ${first.reason}`
  );
}

function allNegativeSentence(outcomes: readonly EntryOutcome[]): string | null {
  if (outcomes.length === 0) return null;
  if (!outcomes.every((outcome) => outcome.netUsd < 0)) return null;

  return `Every one of the ${outcomes.length} simulated entries lost money.`;
}
