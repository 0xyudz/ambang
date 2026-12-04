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
import { useStabilityGrid } from "./useStabilityGrid.js";
import { lookupForRef } from "../position/catalogue-lookup.js";
import { parsePositionQuery, requestRef } from "../position/position-link.js";
import { positionParams } from "../position/position-params.js";
import { useSnapshotLookup } from "../position/useSnapshotLookup.js";
import { APP_CONFIG } from "../../state/app-config.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { PoolMeta } from "../../../../core/types/pool-meta.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

const FIXED_NOW = "1970-01-01T00:00:00.000Z";
const FIXED_RESULT_ID = "stability";

export function StabilityPage({ query }: { readonly query: string }) {
  const parsed = parsePositionQuery(query);
  const load = useSnapshotLookup(lookupForRef(parsed.ok ? requestRef(parsed.request) : null));

  if (!parsed.ok) return <Blocked message={parsed.reason} />;
  if (load.status === "loading") {
    return (
      <Shell>
        <p className="state">Loading the snapshot…</p>
      </Shell>
    );
  }
  if (load.status === "error") return <Blocked message={load.message} />;

  const params = positionParams(load.snapshot, parsed.request);
  if (params === null) {
    return (
      <Blocked message="This pool has no known fee tier, so the grid cannot be built. Size the position first and type one in." />
    );
  }

  return (
    <Shell>
      <Grid
        key={JSON.stringify(params)}
        pool={load.snapshot.pool}
        candles={load.snapshot.series.day}
        params={params}
      />
    </Shell>
  );
}

/**
 * The part that needs the snapshot, split out so the grid hook is called
 * unconditionally on a mounted component.
 *
 * A hook cannot run after an early return, and the page has three of them. Mounting
 * this component only when the snapshot is ready keeps the hook's contract while
 * leaving the page's branching intact.
 */
function Grid({
  pool,
  candles,
  params,
}: {
  readonly pool: PoolMeta;
  readonly candles: readonly Candle[];
  readonly params: SimParams;
}) {
  const progress = useStabilityGrid({
    base: { pool, candles, params, config: APP_CONFIG, now: FIXED_NOW, resultId: FIXED_RESULT_ID },
    candles,
    params,
    config: APP_CONFIG,
  });

  if (progress.status === "running") {
    return (
      <p className="state" role="status">
        Measuring {String(progress.done)} of {String(progress.total)} widths against every
        period the snapshot supports…
      </p>
    );
  }

  return (
    <StabilityCard
      grid={progress.grid}
      widthPct={params.widthPct}
      minWindows={APP_CONFIG.stability.minWindowsPerCell}
    />
  );
}

function Shell({ children }: { readonly children: React.ReactNode }) {
  return (
    <section className="stability-page">
      <h1>Window stability</h1>
      <p className="stability-page__lede">
        A range that worked over the last 30 days may have worked because of those 30
        days. This screen re-runs the same position from every starting point the
        snapshot holds, at each period length, and shows how often it ended ahead.
      </p>
      {children}
    </section>
  );
}

function Blocked({ message }: { readonly message: string }) {
  return (
    <Shell>
      <p className="state state--error" role="alert">
        {message}
      </p>
      <p className="state">
        <a href="#/pools">Pick a pool</a> and size the position again.
      </p>
    </Shell>
  );
}
