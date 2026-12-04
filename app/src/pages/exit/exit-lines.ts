/**
 * The exit-dependency panel's rows and sentences, as data.
 *
 * ## Why the table is built here rather than in the component
 *
 * Every row carries a **share of the stable total**, and that share must be the same
 * arithmetic the headline used. Building it beside the headline means the two cannot
 * disagree: a row that recomputed its own percentage against a different denominator
 * would make the table look like it contradicted the sentence above it.
 *
 * ## Why this pool is marked rather than moved to the top
 *
 * The rows are ordered by reserve, because that is the question — which venues hold
 * the exit — and reordering to put the reader's own pool first would break the
 * ranking that makes the list readable. It is marked instead, so a reader can see at
 * a glance how far down their own venue sits.
 *
 * ## Why the loading, empty and error states produce lines too
 *
 * A panel that renders nothing while loading, and nothing when no scan exists, is
 * indistinguishable from one that measured and found no dependency. Each state gets a
 * sentence, so the reader always knows which of the three they are looking at.
 */
import { formatPctPoints } from "../../../../core/format/pct.js";
import { formatUsdCompact } from "../../../../core/format/usd.js";
import {
  EXIT_DISCLOSURE,
  EXIT_HEADING,
  EXIT_LEDE,
  exitCoverageLine,
  exitSpreadLine,
  exitVerdict,
} from "../../../../core/format/exit-copy.js";
import type { ExitDependency, ExitRoute } from "../../../../core/types/exit-dependency.js";
import type { ExitDependencyState } from "./useExitDependency.js";

/** One stable-exit venue, as a row the reader can check against the file. */
export type ExitRow = {
  readonly key: string;
  readonly name: string;
  readonly dex: string;
  readonly reserve: string;
  readonly share: string;
  /** The pool the position is in, so the row can be marked. */
  readonly isThisPool: boolean;
};

export type ExitPanel = {
  readonly heading: string;
  readonly lede: string;
  /** The verdict, the spread and the coverage, in that order. */
  readonly lines: readonly { readonly key: string; readonly text: string; readonly kind: "finding" | "unavailable" }[];
  readonly rows: readonly ExitRow[];
  readonly rowsCaption: string;
  readonly disclosure: string;
};

export function exitPanel(state: ExitDependencyState, pool: string): ExitPanel {
  if (state.status === "loading") return pending();
  if (state.status === "error") return failed(state.message);
  if (state.status === "not-recorded") return notRecorded();

  return measured(state.reading, pool);
}

function measured(reading: ExitDependency, pool: string): ExitPanel {
  return {
    heading: EXIT_HEADING,
    lede: EXIT_LEDE,
    lines: [
      { key: "exit-verdict", text: exitVerdict(reading), kind: reading.unavailable === null ? "finding" : "unavailable" },
      { key: "exit-spread", text: exitSpreadLine(reading), kind: reading.effectiveVenues === null ? "unavailable" : "finding" },
      { key: "exit-coverage", text: exitCoverageLine(reading), kind: "finding" },
    ],
    rows: reading.stableRoutes.map((route) => row(route, reading, pool)),
    rowsCaption: "Stable-exit pools, largest reserve first",
    disclosure: EXIT_DISCLOSURE,
  };
}

function row(route: ExitRoute, reading: ExitDependency, pool: string): ExitRow {
  return {
    key: route.poolAddress,
    name: route.poolName,
    dex: route.dex ?? "unlisted venue",
    reserve: formatUsdCompact(route.reserveUsd),
    share: shareOf(route, reading),
    isThisPool: route.poolAddress === pool,
  };
}

/**
 * One row's share of the stable total.
 *
 * `—` rather than `0%` when the total is not positive: a row cannot hold a share of
 * nothing, and printing `0%` would claim the pool holds none of a market whose size
 * was never established.
 */
function shareOf(route: ExitRoute, reading: ExitDependency): string {
  if (!(reading.observedReserveUsd > 0)) return "\u2014";

  return formatPctPoints((route.reserveUsd / reading.observedReserveUsd) * 100, 1);
}

function pending(): ExitPanel {
  return shell([
    { key: "exit-loading", text: "Reading the recorded exit routes for this token…", kind: "unavailable" },
  ]);
}

function notRecorded(): ExitPanel {
  return shell([
    {
      key: "exit-absent",
      text:
        "No exit scan was recorded for this token, so how much of its exit runs through this pool " +
        "was not measured. Run `npm run exit -- <pool>` to record it.",
      kind: "unavailable",
    },
  ]);
}

function failed(message: string): ExitPanel {
  return shell([
    {
      key: "exit-error",
      text:
        `Not measured: the recorded exit routes could not be read (${message}). ` +
        "This is a problem loading the file, not a property of the position.",
      kind: "unavailable",
    },
  ]);
}

/** The shell every non-measured state shares, so no state can render as blank. */
function shell(lines: ExitPanel["lines"]): ExitPanel {
  return {
    heading: EXIT_HEADING,
    lede: EXIT_LEDE,
    lines,
    rows: [],
    rowsCaption: "",
    disclosure: EXIT_DISCLOSURE,
  };
}
