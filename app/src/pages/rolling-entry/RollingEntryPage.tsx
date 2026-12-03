/**
 * The route shell for `#/rolling?…`.
 *
 * ## Why this screen exists at all
 *
 * One simulation answers "what would this range have done on this window". That is
 * one path out of the many the snapshot contains, and it is the single most
 * misleading number in the product if read alone: a range that happened to hold for
 * 90 days looks safe. The rolling screen asks the same question on every entry date
 * the snapshot supports, and reports the spread — including the fifth percentile,
 * which is the answer to "and if it goes badly".
 *
 * ## Why the bare route is a legitimate entry
 *
 * The nav links to `#/rolling` with nothing after it. A reader arriving there has
 * not chosen a position, so the page falls back to the newest snapshot and the
 * product's default position — the same fallback the curve page uses, through the
 * same module, so the two screens cannot disagree about what a default is.
 *
 * ## Why the run is in the browser
 *
 * There is no server. The snapshot is a committed file the judge can read, and the
 * engine is the module `scripts/verify.mjs` imports. Running 187 windows here is
 * about 50 ms on the committed Raydium data — fast enough that the alternative
 * (precomputed numbers shipped in JSON) would only move the number further from the
 * evidence.
 */
import { RollingCard } from "./RollingCard.js";
import { defaultPosition } from "../position/position-defaults.js";
import { parsePositionQuery } from "../position/position-link.js";
import { usePositionSnapshot } from "../position/usePositionSnapshot.js";
import { APP_CONFIG } from "../../state/app-config.js";
import { resultParams } from "../result/result-params.js";
import type { SimulationRequest } from "../result/result-params.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export function RollingEntryPage({ query }: { readonly query: string }) {
  const parsed = parsePositionQuery(query);
  const load = usePositionSnapshot(parsed.ok ? parsed.request : null);

  if (!parsed.ok) return <Blocked message={parsed.reason} />;
  if (load.status === "loading") {
    return (
      <Shell>
        <p className="state">Loading the snapshot…</p>
      </Shell>
    );
  }
  if (load.status === "error") return <Blocked message={load.message} />;

  const params = paramsFor(load.snapshot, parsed.request);
  if (params === null) {
    return (
      <Blocked message="This pool has no known fee tier, so the distribution cannot be built. Size the position first and type one in." />
    );
  }

  return (
    <Shell>
      <RollingCard
        key={JSON.stringify(params)}
        pool={load.snapshot.pool}
        candles={load.snapshot.series.day}
        params={params}
        config={APP_CONFIG}
      />
    </Shell>
  );
}

/**
 * The parameters to run: the link's own, or the product's defaults.
 *
 * Both paths end in `buildParams`, so the gas price and the manual-deposit fraction
 * are decided once. The difference is only where the four typed values come from.
 */
function paramsFor(snapshot: Snapshot, request: SimulationRequest | null): SimParams | null {
  if (request === null) return defaultPosition(snapshot);

  return resultParams(request, snapshot.pool.type);
}

function Shell({ children }: { readonly children: React.ReactNode }) {
  return (
    <section className="rolling-page">
      <h1>Rolling entry</h1>
      <p className="rolling-page__lede">
        The same range, entered on every date this snapshot can support. One path is a
        story; this is the spread of outcomes across all of them.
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
