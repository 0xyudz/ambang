/**
 * The three facts about this pool, stated separately because they are different facts.
 *
 * ## Why they must not be collapsed
 *
 * The brief is explicit, and the three genuinely differ:
 *
 *   - **Data availability** — is there a committed snapshot, and how deep is it? A pool with
 *     no snapshot has nothing to research *and* nothing to simulate.
 *   - **Research capability** — how many of the recorded panels can be read? Exit dependency,
 *     wrapper basis, trading hours and coverage read committed files and run no engine, so
 *     they work for a pool the engine may not touch.
 *   - **Simulation authorization** — did a classification authorize the engine? This is the
 *     only one that withholds stability, rolling and the four run panels.
 *
 * A screen that collapsed them would either show a research-only pool as having nothing to
 * offer (wrong: five of the six committed pools have scans) or as being fully analysable
 * (wrong: no committed pool can be simulated). So they travel as three labelled lines, and
 * each names the kind of fact it is.
 *
 * ## Why the counts here are counts of files and never of quality
 *
 * "Three of four recordings exist" is a fact about this deployment. Read as a score it would
 * say the pool is three-quarters good, which is the confusion the whole area exists to
 * prevent. Each line therefore ends by naming what it is a fact about.
 */
import { CAPABILITY_DETAIL, CAPABILITY_LABEL } from "../../state/capability.js";
import { evidenceGap } from "../../state/evidence-gap.js";
import type { Capability } from "../../state/capability.js";
import type { Recordings } from "./panel-access.js";

/** The recorded panels that read committed files, in the order the screen renders them. */
export const RECORDED_PANEL_IDS = ["exit", "basis", "hours", "coverage"] as const;

export type SubjectLine = {
  readonly key: "data" | "research" | "simulation";
  readonly label: string;
  /** The state in a few words. */
  readonly state: string;
  readonly detail: string;
};

export function subjectLines(input: {
  readonly capability: Capability;
  readonly recordings: Recordings;
  readonly date: string;
  readonly historyDays: number;
  /** The newest committed date for this pool, which `date` may not be. */
  readonly newestDate: string;
}): readonly SubjectLine[] {
  return [
    dataLine(input.date, input.historyDays, input.newestDate),
    researchLine(input.recordings),
    simulationLine(input.capability),
  ];
}

/**
 * Which file this page is reading, and whether it is the newest one.
 *
 * ## Why the two cases are separate sentences
 *
 * A link from a result names an exact day, because the two analysis doors have to re-run the
 * position the reader configured — and that position was run on that day. So this page can be
 * reading an older snapshot than the pool has. Saying "the newest recorded file is …" in that
 * case is simply false, and it is the kind of false that matters here: the reader would believe
 * the figures came from the freshest evidence available. The older case therefore names the day
 * the link chose *and* the newer file that exists, so the reader knows both what they are
 * reading and what they are not.
 */
function dataLine(date: string, historyDays: number, newestDate: string): SubjectLine {
  const holding = `holding ${String(historyDays)} days of daily candles. Every figure on this page is read from it.`;

  return {
    key: "data",
    label: "Data availability",
    state: "Committed snapshot",
    detail:
      newestDate === date
        ? `The newest recorded file for this pool is ${date}, ${holding}`
        : `${date} is the snapshot this link named, ${holding} A newer file for this pool exists ` +
          `(${newestDate}); this page is not reading it.`,
  };
}

/**
 * How many recorded panels can be read.
 *
 * `coverage` is counted as available because it inventories the snapshot itself, which
 * exists whenever this page renders at all. The other three depend on a file that may
 * genuinely be absent, and each absence is named by its own panel below.
 */
function researchLine(recordings: Recordings): SubjectLine {
  const available = availableCount(recordings);
  const total = RECORDED_PANEL_IDS.length;

  return {
    key: "research",
    label: "Research capability",
    state: `${String(available)} of ${String(total)} recorded panels`,
    detail:
      "The recorded panels read committed files and run no simulation, so they can be read " +
      "for this pool regardless of whether the engine may run it. A panel that is missing " +
      "names the command that would record it — it does not mean the measurement was zero.",
  };
}

function availableCount(recordings: Recordings): number {
  const flags = [recordings.exit, recordings.basis, recordings.hourly, true];
  return flags.filter((present) => present).length;
}

/**
 * What the classification decided, with its rule and the evidence that would close the gap.
 *
 * The gap is `evidenceGap`, keyed by the classifier's own rule id, so this line cannot
 * describe an absence the classifier did not find.
 */
function simulationLine(capability: Capability): SubjectLine {
  const gap = evidenceGap(capability);

  return {
    key: "simulation",
    label: "Simulation authorization",
    state: CAPABILITY_LABEL[capability.state],
    detail: gap === null ? CAPABILITY_DETAIL[capability.state] : `${CAPABILITY_DETAIL[capability.state]} ${gap}`,
  };
}
