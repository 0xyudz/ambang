/**
 * The two strings the run bar says, as functions rather than JSX branches.
 *
 * ## Why these are not inline in the component
 *
 * They are decisions with three branches each — idle, running, finished — and the
 * page's honesty depends on one of them: before a run there must be no pass count on
 * screen, because a count that was already there would be a number nobody computed
 * this session. A nested ternary inside JSX cannot be tested without mounting React
 * and clicking, so the branches live here and the page renders their result.
 *
 * `no-nested-ternary` is on for the same reason: three branches in one expression read
 * as one decision when they are three.
 *
 * ## Why the summary never claims a total before there is one
 *
 * "Ready. 2 committed snapshots loaded." states the input, not the outcome. The
 * alternative — showing "0 of 6 passed" while waiting — would be a red verdict on
 * checks that have not run.
 */
import type { LabReport } from "./checks.js";

/** The button's label in each of its three states. */
export function buttonLabel(report: LabReport | null, running: boolean): string {
  if (running) return "Running…";
  if (report === null) return "Run the six checks";

  return "Run again";
}

/**
 * What the summary line says before and after a run.
 *
 * `targetCount` is the number of snapshots that could be checked, which is not always
 * the number committed: a pool whose venue has no configured fee tier is dropped with
 * a reason rather than run on an invented fee. Saying "2 committed snapshots loaded"
 * is therefore a statement about what this run covers.
 */
export function summaryText(report: LabReport | null, targetCount: number): string {
  if (report === null) {
    const noun = targetCount === 1 ? "snapshot" : "snapshots";
    return `Ready. ${targetCount} committed ${noun} loaded.`;
  }

  return `${report.passed} of ${report.total} passed in ${report.elapsedMs.toFixed(1)} ms.`;
}
