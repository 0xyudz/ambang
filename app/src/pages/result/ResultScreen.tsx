import { ResultCard } from "./ResultCard.js";
import { useExitDependency } from "../exit/useExitDependency.js";
import { useFeeAudit } from "./useFeeAudit.js";
import { useRunSimulation } from "./useRunSimulation.js";
import { useVenueComparison } from "./useVenueComparison.js";
import { useWrapperBasis } from "../basis/useWrapperBasis.js";
import { positionParams } from "../position/position-params.js";
import { tradingHoursProfile } from "../../../../core/engine/hours/trading-hours.js";
import type { RunRequest } from "./useRunSimulation.js";
import type { SnapshotLoad } from "../position/useSnapshotLookup.js";
import type { SimulationRequest } from "./result-params.js";
import type { SnapshotRef } from "../position/catalogue-lookup.js";

/**
 * The result page's states, as a pure function of what the link said and what
 * loaded.
 *
 * ## Why this is separate from the page
 *
 * `useRunSimulation` is a hook, so the page cannot call it after a conditional
 * return, and a component that both loads and renders cannot be rendered in a test
 * without a network stub. Splitting the render out means the claim that needs
 * pinning — "a bare `#/result` renders a card, not an error about a link the user
 * never wrote" — is reachable as a value.
 *
 * ## Why a bare `#/result` is a legitimate entry
 *
 * The nav links to `#/result` with nothing after it. This page used to answer "This
 * link does not name a pool and a snapshot date" — a sentence about a link nobody
 * wrote, on a screen reached by clicking a menu item — while `#/stability` and
 * `#/rolling` rendered real numbers from the same click. `parsePositionQuery`
 * distinguishes "names no position" from "names something unusable", and only the
 * second is a refusal.
 *
 * ## Why the run is given the file that was loaded
 *
 * A bare route names no date, so the loader resolves one. The receipt records
 * `pool` and `date` as locators, and a locator that disagreed with the file actually
 * read would make the receipt point at a snapshot the run never used.
 */
export function ResultScreen({
  parsed,
  load,
}: {
  readonly parsed: { readonly ok: true; readonly request: SimulationRequest | null } | { readonly ok: false; readonly reason: string };
  readonly load: SnapshotLoad;
}) {
  if (!parsed.ok) return <Blocked message={parsed.reason} />;
  if (load.status === "loading") return <Loading />;
  if (load.status === "error") return <Blocked message={load.message} />;

  const params = positionParams(load.snapshot, parsed.request);
  if (params === null) {
    return (
      <Blocked
        message={
          "This pool has no known fee tier, so there is no position to run. " +
          "Size the position first and type one in."
        }
      />
    );
  }

  return <ResultRun request={{ ...load.ref, params }} />;
}

/** The run, once the parameters are known. */
function ResultRun({ request }: { readonly request: RunRequest }) {
  const run = useRunSimulation(request);
  // Called unconditionally, before the early returns: hooks cannot run after a
  // conditional return, and the card is not rendered until the run is ready.
  const venues = useVenueComparison(
    run.status === "ready"
      ? { snapshot: run.snapshot, output: run.output, params: run.params }
      : null,
  );
  // The fee audit reads a 104 KB tape, so it is fetched after the run is ready
  // rather than with it. Called unconditionally for the same reason as `venues`.
  const feeAudit = useFeeAudit(
    run.status === "ready"
      ? { snapshot: run.snapshot, output: run.output, params: run.params }
      : null,
  );
  // The exit scan is a separate recorded file keyed by token, so it is loaded
  // beside the card rather than with the snapshot. Unconditional for the same
  // reason as the two hooks above.
  const exitDependency = useExitDependency(
    run.status === "ready" ? { pool: run.snapshot.pool.address } : null,
  );
  // The wrapper basis reads a small recorded scan keyed by asset, and only three
  // assets have one. Unconditional for the same reason as the three hooks above.
  const wrapperBasis = useWrapperBasis(
    run.status === "ready" ? { pool: run.snapshot.pool.address } : null,
  );

  if (run.status === "loading") return <Loading />;
  if (run.status === "error") return <Blocked message={run.message} />;

  return (
    <section className="result">
      <h1>Simulation result</h1>
      <ResultCard
        output={run.output}
        receipt={run.receipt}
        snapshot={run.snapshot}
        params={run.params}
        resolution={run.resolution}
        venues={venues}
        diagnosis={run.diagnosis}
        feeAudit={feeAudit}
        exitDependency={exitDependency}
        wrapperBasis={wrapperBasis}
        hours={tradingHoursProfile(run.snapshot.series.hour)}
      />
    </section>
  );
}

function Loading() {
  return (
    <section className="result">
      <h1>Simulation result</h1>
      <p className="state">Computing…</p>
    </section>
  );
}

/** Every dead end says what is wrong and where to fix it, never a zero. */
function Blocked({ message }: { readonly message: string }) {
  return (
    <section className="result">
      <h1>Simulation result</h1>
      <p className="state state--error" role="alert">
        {message}
      </p>
      <p className="state">
        <a href="#/pools">Pick a pool</a> and size the position again.
      </p>
    </section>
  );
}

/** Re-exported so a caller does not have to name the ref type twice. */
export type { SnapshotRef };
