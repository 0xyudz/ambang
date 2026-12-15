/**
 * The four recorded panels, read once for the whole screen.
 *
 * ## Why this is one hook instead of four components calling their own
 *
 * The Basic view draws a dashboard of the same evidence the Advanced view tabulates. If each
 * view mounted its own `useExitDependency` and `useWrapperBasis`, the two views would be two
 * reads of the same files and — worse — two places that could later build the panel differently.
 * Building every panel here means the chart in Basic and the table in Advanced are literally the
 * same object: the dashboard cannot disagree with the evidence because there is nothing to
 * disagree with.
 *
 * ## Why the raw states travel beside the built panels
 *
 * A panel's lines are sentences, and a dashboard metric needs the number inside one. Parsing
 * `"At most 71.3% of this token's stable exit…"` back into a figure would be the worst of both
 * worlds — brittle, and a second interpretation of the same text. So the hook keeps the states
 * the builders were given, and a card reads `reading.sharePct` from the same value the sentence
 * was formatted from.
 *
 * ## Why the panels are built eagerly
 *
 * All four builders are pure functions over already-loaded values, and every one of them returns
 * a printable panel in every state — that is their contract. There is no branch here where a
 * builder would be wasted work, and building them together is what lets the coverage panel's
 * count and the four panels' own states be read in one pass.
 */
import { basisPanel } from "../basis/basis-lines.js";
import { useWrapperBasis } from "../basis/useWrapperBasis.js";
import { exitPanel } from "../exit/exit-lines.js";
import { useExitDependency } from "../exit/useExitDependency.js";
import { tradingHoursPanel } from "../hours/trading-hours-lines.js";
import { coveragePanel } from "./coverage-lines.js";
import { tradingHoursProfile } from "../../../../core/engine/hours/trading-hours.js";
import type { BasisPanel } from "../basis/basis-lines.js";
import type { WrapperBasisState } from "../basis/useWrapperBasis.js";
import type { ExitPanel } from "../exit/exit-lines.js";
import type { ExitDependencyState } from "../exit/useExitDependency.js";
import type { TradingHoursPanel } from "../hours/trading-hours-lines.js";
import type { CoveragePanel } from "./coverage-lines.js";
import type { Recordings } from "./panel-access.js";
import type { HourProfileOutcome } from "../../../../core/types/trading-hours.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/** Everything the screen knows about this pool's committed files, built once. */
export type RecordedReadings = {
  /** The exit scan's state, so a card can read the number the verdict sentence was built from. */
  readonly exitState: ExitDependencyState;
  readonly basisState: WrapperBasisState;
  readonly hoursOutcome: HourProfileOutcome;
  readonly exit: ExitPanel;
  readonly basis: BasisPanel;
  readonly hours: TradingHoursPanel;
  readonly coverage: CoveragePanel;
};

export type RecordedReadingsInput = {
  readonly pool: string;
  readonly date: string;
  readonly snapshot: Snapshot;
  readonly recordings: Recordings;
};

export function useRecordedReadings(input: RecordedReadingsInput): RecordedReadings {
  const exitState = useExitDependency({ pool: input.pool });
  const basisState = useWrapperBasis({ pool: input.pool });
  const hoursOutcome = tradingHoursProfile(input.snapshot.series.hour);

  return {
    exitState,
    basisState,
    hoursOutcome,
    exit: exitPanel(exitState, input.pool),
    basis: basisPanel(basisState),
    hours: tradingHoursPanel(hoursOutcome),
    coverage: coveragePanel({
      recordings: input.recordings,
      historyDays: input.snapshot.series.day.length,
      date: input.date,
    }),
  };
}
