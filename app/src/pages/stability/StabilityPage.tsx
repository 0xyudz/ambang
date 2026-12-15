/**
 * The route shell for `#/stability?…`.
 *
 * ## Why a link without parameters is not an error
 *
 * The nav links to `#/stability` with nothing after it. That is a legitimate entry
 * point — a reader who wants to see the shape before choosing a position — so it
 * falls back to the newest snapshot and the product's default position, through the
 * same module every other position screen uses. Only a link that *names* something
 * unusable is refused, and it is refused with the result page's own sentence.
 *
 * ## Why the grid is computed in the browser
 *
 * There is no server. `dist/` is static files, the snapshot is a committed JSON file
 * a judge can also read, and the engine is the module the verifier imports. Running
 * the grid here is what makes every cell on screen checkable against the file it came
 * from, and it is why the number of simulations in the progress line can be trusted.
 *
 * ## Why the page renders progress rather than a spinner
 *
 * The exhaustive grid is about a second on the largest snapshot. A spinner would hide
 * the fact that the work is real and would leave the reader with no idea whether the
 * screen had hung. The progress line names how many widths are done, so the wait is
 * legible.
 */
import { StabilityCard } from "./StabilityCard.js";
import { Loading } from "../../components/Loading.js";
import { useStabilityGrid } from "./useStabilityGrid.js";
import { AnalysisBlocked, AnalysisShell, AnalysisUnknown, ANALYSIS_WAYS } from "../position/AnalysisShell.js";
import { RefusalWithWays } from "../../components/RunRefusal.js";
import { lookupForRef } from "../position/catalogue-lookup.js";
import { parsePositionQuery, requestRef } from "../position/position-link.js";
import { positionParams } from "../position/position-params.js";
import { useSnapshotLookup } from "../position/useSnapshotLookup.js";
import { APP_CONFIG } from "../../state/app-config.js";
import { useRunGate } from "../../state/run-gate.js";
import type { RunGate } from "../../../../core/types/authorization.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

const FIXED_NOW = "1970-01-01T00:00:00.000Z";
const FIXED_RESULT_ID = "stability";

/** The head and lede, in one place because the blocked state renders them too. */
const TITLE = "Window stability";
const LEDE =
  "A range that worked over the last 30 days may have worked because of those 30 days. This " +
  "screen re-runs the same position from every starting point the snapshot holds, at each period " +
  "length, and shows how often it ended ahead.";

export function StabilityPage({ query }: { readonly query: string }) {
  const parsed = parsePositionQuery(query);
  const load = useSnapshotLookup(lookupForRef(parsed.ok ? requestRef(parsed.request) : null));

  if (!parsed.ok) return <Unbuildable message={parsed.reason} />;
  if (load.status === "loading") {
    return (
      <Shell>
        <Loading>Loading the snapshot…</Loading>
      </Shell>
    );
  }
  if (load.status === "error") return <Unbuildable message={load.message} />;

  const params = positionParams(load.snapshot, parsed.request);
  if (params === null) {
    return (
      <Unbuildable message="This pool has no known fee tier, so the grid cannot be built. Size the position first and type one in." />
    );
  }

  return (
    <Shell>
      <Gated
        key={JSON.stringify(params)}
        snapshot={load.snapshot}
        params={params}
      />
    </Shell>
  );
}

/**
 * The part that needs the gate, split out so both hooks are called unconditionally on a
 * mounted component.
 *
 * A hook cannot run after an early return, and the page has three of them. Mounting this
 * component only when the snapshot is ready keeps both hooks' contracts while leaving the
 * page's branching intact.
 *
 * ## Why the gate is read here rather than inside `useStabilityGrid`
 *
 * `useStabilityGrid` checks the gate it is given and turns a refusal into a `refused`
 * state, so the grid never computes a row for an unclassified pool. But it cannot *obtain*
 * the gate: that requires the evidence read, a trusted clock, and the choice of `asOf`,
 * all of which belong to the application boundary. So the page reads the gate and the hook
 * enforces it — one decision, two places it has to hold.
 */
function Gated({ snapshot, params }: { readonly snapshot: Snapshot; readonly params: SimParams }) {
  const state = useRunGate(snapshot, snapshot.fetchedAt.slice(0, 10), params);

  if (state.status === "loading") {
    return (
      <p className="state" role="status">
        Asking the server whether this pool is authorised to be simulated.
      </p>
    );
  }

  if (state.status === "unavailable") return <AnalysisUnknown message={state.message} />;

  if (!state.gate.ok) {
    return (
      <RefusalWithWays
        gate={state.gate}
        consequence="The grid would be a measurement of a position nobody classified."
        ways={ANALYSIS_WAYS}
      />
    );
  }

  return <Grid snapshot={snapshot} params={params} gate={state.gate} />;
}

/**
 * The grid, once the pool is authorised.
 *
 * `snapshot` rather than `pool` and `candles` separately: the request needs all three of
 * the snapshot's pool, its day series and its address, and passing the file is what keeps
 * the request's base and the candles provably the same recording.
 */
function Grid({
  snapshot,
  params,
  gate,
}: {
  readonly snapshot: Snapshot;
  readonly params: SimParams;
  readonly gate: RunGate;
}) {
  const progress = useStabilityGrid({
    gate,
    base: {
      pool: snapshot.pool,
      candles: snapshot.series.day,
      params,
      config: APP_CONFIG,
      now: FIXED_NOW,
      resultId: FIXED_RESULT_ID,
    },
    candles: snapshot.series.day,
    params,
    config: APP_CONFIG,
  });

  if (progress.status === "running") return <Running done={progress.done} total={progress.total} />;
  // `useStabilityGrid` re-checks the gate before the first row, so this branch is
  // reachable even though `Gated` already refused a refused gate. It is kept because the
  // hook is the enforcement point: a caller that skipped the page would still get a
  // sentence rather than a grid.
  if (progress.status === "refused") return <Refused reason={progress.reason} rule={progress.rule} />;

  return (
    <StabilityCard
      grid={progress.grid}
      widthPct={params.widthPct}
      minWindows={APP_CONFIG.stability.minWindowsPerCell}
    />
  );
}

/** The progress line, which is what makes a one-second wait legible. */
function Running({ done, total }: { readonly done: number; readonly total: number }) {
  return (
    <p className="state" role="status">
      Measuring {String(done)} of {String(total)} widths against every period the snapshot
      supports…
    </p>
  );
}

/** A refusal that reached the grid, said in the same words the page uses. */
function Refused({ reason, rule }: { readonly reason: string; readonly rule: string }) {
  return (
    <p className="state state--error" role="alert">
      This pool is not authorized to be simulated: {reason} (rule {rule}).
    </p>
  );
}

/**
 * The page frame, shared with `#/rolling`.
 *
 * ## Why this now composes `AnalysisShell` instead of its own `h1`
 *
 * It carried a private `.stability-page h1` with its own size and tracking, so this screen and
 * `#/rolling` were the two pages in the product whose title was set in a different system from
 * Discover, Research and the Planner. `AnalysisShell` renders the same three elements — eyebrow,
 * title, lede — and the two pages share it, so neither can drift from the other.
 *
 * The eyebrow says `Intelligence`, which the navigation cannot: a reader arrives here from a result
 * link, so it is the only cue that this screen analyses the position they just ran rather than
 * asking them to configure a new one.
 */
function Shell({ children }: { readonly children: React.ReactNode }) {
  return (
    <AnalysisShell title={TITLE} lede={LEDE}>
      {children}
    </AnalysisShell>
  );
}

/**
 * The link or the snapshot could not be read, so no question was asked.
 *
 * ## Why this is the shared `Blocked` card rather than two red paragraphs
 *
 * It was `<p class="state state--error">` followed by `<p class="state">`, which put a red outline
 * around a sentence on a page whose other states are a chart and a refusal block — so the one
 * state that is *not* a finding about the pool was the loudest thing on the screen.
 */
function Unbuildable({ message }: { readonly message: string }) {
  return <AnalysisBlocked title={TITLE} lede={LEDE} subject="grid" message={message} />;
}
