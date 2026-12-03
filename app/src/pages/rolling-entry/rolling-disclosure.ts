/**
 * How to read the rolling screen, in two paragraphs.
 *
 * ## Why the disclaimer is not page copy
 *
 * A distribution of outcomes across entry dates looks like a backtest, and a reader
 * who believes it is one will read the win rate as evidence that a strategy works.
 * It is not: it is one fixed range, entered on every date the snapshot supports,
 * with no rebalancing decision and no exit rule of its own. The sentence is the one
 * piece of copy on this screen that must never be softened for tone, so it lives in
 * `core/format/rolling-claim.ts` beside the counts it qualifies and is re-exported
 * here. A test asserts it reaches the page; nobody has to remember to check.
 *
 * ## Why there is a second paragraph
 *
 * The first says what the distribution is not. The second says why it is still
 * worth reading — it answers "how often does this range hold up" — and points the
 * reader at the tail rather than the average, which is the whole reason the screen
 * exists.
 */

export { ROLLING_DISCLAIMER } from "../../../../core/format/rolling-claim.js";

export const ROLLING_SCOPE =
  "Nothing here is rebalanced or stopped out: each entry holds the same range for the " +
  "whole horizon. Read the 5th percentile first — it is what the bad case looked like " +
  "on data that actually happened, not a bound on the future.";
