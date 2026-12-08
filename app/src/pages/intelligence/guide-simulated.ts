/**
 * The four panels the result card computes beside a run.
 *
 * ## Why these are separated from the recorded four
 *
 * These need engine output — a `SimulateOutput`, a gate, a parameter set — so they cannot
 * render for a pool Ambang may not simulate. The recorded four can. That difference is the
 * whole reason Intelligence groups its panels the way it does, so it is written here as a
 * property of the panel rather than repeated at each call site.
 *
 * ## Why the `doesNotProve` lines are about the *comparison*
 *
 * Each of these panels compares two things that were both computed by this product — two
 * resolutions, two venues, two fee estimates, two halves of one score. The tempting reading
 * is always that the comparison ranks the pool. None of them does, and each sentence names
 * the ranking it refuses.
 */
import type { PanelGuide, SimulatedPanelId } from "./panel-guide.js";

export const SIMULATED_GUIDE: Readonly<Record<SimulatedPanelId, PanelGuide>> = {
  resolution: {
    id: "resolution",
    name: "Resolution gap",
    question: "Would the answer change if the candles were finer?",
    measures:
      "The same position run twice over the same window: once on the daily series and once " +
      "on the hourly series, with the difference in net outcome and in time in range.",
    means:
      "How much of the result is an artefact of the daily close. A wide gap says the daily " +
      "candle hides movement that a position inside the range would have felt.",
    doesNotProve:
      "Which of the two is the true answer, and nothing about any window other than the one " +
      "measured. The hourly series is finer, not exact.",
    data:
      "Both arms are recomputed from the same committed snapshot by the resolution-gap use " +
      "case, which is separate from the engine so the receipt hash is unchanged.",
    limits:
      "Needs an hourly series covering the window. Snapshots without one produce no gap, and " +
      "the panel reports the absence instead of a zero difference.",
  },
  venues: {
    id: "venues",
    name: "Venue comparison",
    question: "How would this position have done on the other recorded venues?",
    measures:
      "The same parameters run against every other pool in the committed catalogue, with " +
      "each venue's own classification carried alongside its result.",
    means:
      "Whether this result is a property of the range or of this pool's particular history. " +
      "A second venue that also held up is weaker evidence for a single venue being special.",
    doesNotProve:
      "That one venue is better. The pools differ in age, depth and mechanism, and a higher " +
      "net figure on a younger snapshot is a shorter history, not a better choice.",
    data:
      "data/index.json and one snapshot per pool, each gated by the same classification this " +
      "run used.",
    limits:
      "Only pools with a committed snapshot can appear, and a refused venue is shown refused " +
      "rather than dropped. The comparison inherits this run's parameters and authorization.",
  },
  "fee-audit": {
    id: "fee-audit",
    name: "Fee audit",
    question: "Does the modelled fee match what the pool actually charged?",
    measures:
      "The fee the engine estimated for one day against the fee implied by the recorded " +
      "trade tape for that same day and band.",
    means:
      "Whether the fee term — the largest positive number in the net figure — is in the right " +
      "range on this pool, or is a model that happens to look plausible.",
    doesNotProve:
      "That the estimate is right on any other day. One tape is one day, and the comparison " +
      "is against a model that already assumes volume is spread through the day.",
    data:
      "The run's own bounds and the recorded tape for the snapshot's newest day, read after " +
      "the card renders so a missing tape cannot take the card down.",
    limits:
      "Most recorded days have no tape, and 'no tape' is reported as an absence rather than " +
      "as agreement. A tape covers the swaps it covers, not the pool's whole volume.",
  },
  score: {
    id: "score",
    name: "Score audit",
    question: "What is the published health score actually made of?",
    measures:
      "The four weighted components of the position health score, each on its own scale, " +
      "beside the band the total falls into.",
    means:
      "Which component moved the total, so a reader can see whether a good band came from " +
      "time in range, fee coverage, drawdown or the cost ratio.",
    doesNotProve:
      "That the position is safe, or that the score compares across pools. The weights are " +
      "this product's rubric, not a market measure, and they sum to a fixed 100 points.",
    data:
      "The engine's own health breakdown for this run, with the component labels and the " +
      "disclosure that accompanies them.",
    limits:
      "The score exists only for an authorized run. It reads the same numbers the card " +
      "prints, so it cannot disagree with them — and it inherits every assumption they carry.",
  },
};
