/**
 * The card and the four qualification panels, read after the parameters are known.
 *
 * ## Why this is a separate module from the screen
 *
 * `ResultScreen` decides *which state* the page is in; this module is the one state that
 * renders a card. They are different jobs with different dependencies — the screen takes a
 * parsed link and a snapshot load, this takes a run request — and keeping them together
 * made a single file that could not say either in one screenful.
 *
 * ## Why the panels are gathered in one function
 *
 * Each panel is a separate recorded file or a separate computation with its own load
 * state, and none of them may block the card. A reader asking "what else does this screen
 * read" should find one function that answers it, rather than four hook calls interleaved
 * with the page's branches.
 *
 * ## Why every hook is called before the early returns
 *
 * Hooks cannot run after a conditional return. `useRunSimulation` starts in `loading`, so
 * the first render always takes the early return — which means the panel hooks must be
 * above it or they would never run at all. The view mode's `useState` is above them for
 * the same reason.
 *
 * ## Why this page now has a view toggle
 *
 * The two evidence tables it renders — the stable-exit venues and the wrapper prices — are
 * the same two `PoolDetailPage` renders, and that page has had a Basic/Advanced control
 * since it shipped. Both panels defaulted to `detail="evidence"`, so the result page
 * printed eight to fourteen rows of evidence under a card whose own figures are seven
 * numbers, and a reader who wanted the claim without the audit had no way to ask for it.
 *
 * The toggle is *below* the run, not above it: the card's own figures, the verdict, every
 * finding line, every disclosure and the receipt render in both views. Only the two
 * evidence tables collapse — the same rule `panel-detail.ts` states, and the reason a
 * refusal or a loading line has no toggle beside it: there are no panels to collapse yet.
 */
import { useState } from "react";

import { ResultCard } from "./ResultCard.js";
import { ResultRefusal, ResultUnavailable } from "./ResultNotice.js";
import { failureOf } from "./result-failures.js";
import { Loading } from "../../components/Loading.js";
import { ViewToggle } from "../../components/ViewToggle.js";
import { useExitDependency } from "../exit/useExitDependency.js";
import { useFeeAudit } from "./useFeeAudit.js";
import { useRunSimulation } from "./useRunSimulation.js";
import { useVenueComparison } from "./useVenueComparison.js";
import { useWrapperBasis } from "../basis/useWrapperBasis.js";
import { tradingHoursProfile } from "../../../../core/engine/hours/trading-hours.js";
import type { PanelDetail } from "../../components/panel-detail.js";
import type { RunRequest, SimulationRun } from "./useRunSimulation.js";
import type { ViewMode } from "../../components/ViewToggle.js";
import type { WrapperBasisState } from "../basis/useWrapperBasis.js";
import type { ExitDependencyState } from "../exit/useExitDependency.js";
import type { FeeAuditState } from "./useFeeAudit.js";
import type { VenueComparisonState } from "./useVenueComparison.js";

/**
 * What Basic withholds here, said in this page's own terms.
 *
 * `VIEW_HINT` is written for the pool page and promises "the snapshot list", which the
 * result page does not render. A hint that describes a different screen's contents is
 * worse than none: it tells the reader to look for something that is not there.
 */
const RESULT_VIEW_HINT =
  "Basic shows the verdict, the figures, every finding and the receipt. Advanced adds the " +
  "stable-exit and wrapper-price tables behind the two scans.";

/** The four qualification panels, each with its own load state. */
export type Panels = {
  readonly venues: VenueComparisonState;
  readonly feeAudit: FeeAuditState;
  readonly exitDependency: ExitDependencyState;
  readonly wrapperBasis: WrapperBasisState;
};

/**
 * The run, from request to card.
 *
 * The subject of the page — which pool, which snapshot — is the head's job, so this
 * component takes only the request. A refusal has no output and no receipt, and the head
 * has already named the pool the link asked about; repeating it here would be a second
 * place that can disagree with the first.
 */
export function ResultBody({ request }: { readonly request: RunRequest }) {
  const run = useRunSimulation(request);
  const panels = usePanels(run);
  // Basic by default: the card's figures and findings are the answer, and the two evidence
  // tables are the audit of two of them.
  const [mode, setMode] = useState<ViewMode>("basic");

  if (run.status === "loading") {
    return <Loading>Computing the position against the snapshot’s own candles.</Loading>;
  }
  if (run.status === "error") {
    // A refusal is the server deciding about the pool; everything else is a failure to get a
    // decision. They are rendered differently because they are different facts, and the
    // refusal's sentence comes from `refusalMessage` rather than from the wire string.
    if (run.gate !== null) return <ResultRefusal gate={run.gate} />;

    return <ResultUnavailable {...failureOf(run)} />;
  }

  return (
    <>
      <div className="result__view">
        <ViewToggle mode={mode} onChange={setMode} label="How much detail to show" />
        <p className="ui-hint">{RESULT_VIEW_HINT}</p>
      </div>
      <Ready run={run} panels={panels} detail={mode === "advanced" ? "evidence" : "verdict"} />
    </>
  );
}

/** The four panels, read beside the run rather than inside it. */
function usePanels(run: SimulationRun): Panels {
  const ready = run.status === "ready" ? run : null;

  // The venue comparison inherits the card's own gate rather than obtaining a second one:
  // both arms are the same position, and a second classification could disagree.
  const venues = useVenueComparison(
    ready === null
      ? null
      : { snapshot: ready.snapshot, output: ready.output, params: ready.params, gate: ready.gate },
  );
  // The fee audit reads a 104 KB tape, so it is fetched after the run is ready rather
  // than with it.
  const feeAudit = useFeeAudit(
    ready === null
      ? null
      : { snapshot: ready.snapshot, bounds: ready.output.bounds, params: ready.params },
  );
  // The exit scan is a separate recorded file keyed by token.
  const exitDependency = useExitDependency(
    ready === null ? null : { pool: ready.snapshot.pool.address },
  );
  // The wrapper basis reads a small recorded scan keyed by asset, and only three assets
  // have one.
  const wrapperBasis = useWrapperBasis(
    ready === null ? null : { pool: ready.snapshot.pool.address },
  );

  return { venues, feeAudit, exitDependency, wrapperBasis };
}

/**
 * The card, once every number it needs exists.
 */
function Ready({
  run,
  panels,
  detail,
}: {
  readonly run: Extract<SimulationRun, { status: "ready" }>;
  readonly panels: Panels;
  /** `verdict` collapses the two evidence tables; every claim and caveat still renders. */
  readonly detail: PanelDetail;
}) {
  return (
    <ResultCard
      output={run.output}
      receipt={run.receipt}
      snapshot={run.snapshot}
      params={run.params}
      resolution={run.resolution}
      venues={panels.venues}
      diagnosis={run.diagnosis}
      feeAudit={panels.feeAudit}
      exitDependency={panels.exitDependency}
      wrapperBasis={panels.wrapperBasis}
      hours={tradingHoursProfile(run.snapshot.series.hour)}
      detail={detail}
    />
  );
}


