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
 * above it or they would never run at all.
 */
import { ResultCard } from "./ResultCard.js";
import { useExitDependency } from "../exit/useExitDependency.js";
import { useFeeAudit } from "./useFeeAudit.js";
import { useRunSimulation } from "./useRunSimulation.js";
import { useVenueComparison } from "./useVenueComparison.js";
import { useWrapperBasis } from "../basis/useWrapperBasis.js";
import { tradingHoursProfile } from "../../../../core/engine/hours/trading-hours.js";
import type { RunRequest, SimulationRun } from "./useRunSimulation.js";
import type { WrapperBasisState } from "../basis/useWrapperBasis.js";
import type { ExitDependencyState } from "../exit/useExitDependency.js";
import type { FeeAuditState } from "./useFeeAudit.js";
import type { VenueComparisonState } from "./useVenueComparison.js";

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

  if (run.status === "loading") return <p className="state">Computing…</p>;
  if (run.status === "error") return <Refused message={run.message} />;

  return <Ready run={run} panels={panels} />;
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
    ready === null ? null : { snapshot: ready.snapshot, output: ready.output, params: ready.params },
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

/** The card, once every number it needs exists. */
function Ready({
  run,
  panels,
}: {
  readonly run: Extract<SimulationRun, { status: "ready" }>;
  readonly panels: Panels;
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
    />
  );
}

/**
 * A run that did not happen.
 *
 * The message is the gate's own sentence when the pool was refused, and the engine's when
 * something else failed. Neither is reworded here: a second phrasing would be a second
 * claim about why the card is absent.
 */
function Refused({ message }: { readonly message: string }) {
  return (
    <div className="result__notice">
      <p className="state state--error" role="alert">
        {message}
      </p>
      <p className="state">
        <a href="#/discover">Pick a pool</a> and size the position again.
      </p>
    </div>
  );
}
