/**
 * The route shell for `#/result?pool=…&date=…&size=…&width=…&lookback=…&fee=…&costs=…`.
 *
 * ## Why the snapshot is fetched before the parameters are built
 *
 * The URL carries the parameters but not the pool's **type**, and the type decides
 * which IL model the engine runs. So the page cannot build a `SimParams` until it
 * has the snapshot. The run that follows does not fetch again: `loadSnapshot`
 * caches by `pool/date`, so the second read resolves from the same promise.
 *
 * The alternative would be to put the model in the URL. That would let a hand-edited
 * link claim a CLMM pool is constant-product, and the run would then produce a
 * receipt whose params the form could never have generated — a verifiable result
 * for a question nobody asked.
 *
 * ## Why the link is parsed before anything is fetched
 *
 * A link with a missing or illegal parameter has no run to make. Reading it first
 * means the error names the query key, which is the only thing the user can fix.
 *
 * ## Why there are two components
 *
 * `useRunSimulation` is a hook, so it cannot be called after a conditional return.
 * The page has several: an unparseable link, a loading snapshot, a missing file, a
 * snapshot whose type yields no model. So the hook lives in `ResultRun`, which is
 * only mounted once the request is complete.
 */
import { parseResultQuery, resultLocation, resultParams } from "./result-params.js";
import { ResultCard } from "./ResultCard.js";
import { useRunSimulation } from "./useRunSimulation.js";
import { useSnapshotAt } from "./useSnapshotAt.js";
import type { RunRequest } from "./useRunSimulation.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

export function ResultPage({ query }: { readonly query: string }) {
  const parsed = parseResultQuery(query);
  const load = useSnapshotAt(resultLocation(parsed));

  if (!parsed.ok) return <Blocked message={parsed.reason} />;

  if (load.status === "loading") {
    return (
      <section className="result">
        <h1>Simulation result</h1>
        <p className="state">Loading the snapshot…</p>
      </section>
    );
  }

  if (load.status === "error") return <Blocked message={load.message} />;

  const params = resultParams(parsed.request, load.snapshot.pool.type);
  if (params === null) {
    return (
      <Blocked
        message={
          "The link's parameters do not describe a complete position. " +
          "Start again on the Size screen."
        }
      />
    );
  }

  return <ResultRun request={requestFor(parsed.request, params)} />;
}

function requestFor(
  request: { readonly pool: string; readonly date: string },
  params: SimParams,
): RunRequest {
  return { pool: request.pool, date: request.date, params };
}

/** The run, once the parameters are known. */
function ResultRun({ request }: { readonly request: RunRequest }) {
  const run = useRunSimulation(request);

  if (run.status === "loading") {
    return (
      <section className="result">
        <h1>Simulation result</h1>
        <p className="state">Computing…</p>
      </section>
    );
  }

  if (run.status === "error") return <Blocked message={run.message} />;

  return (
    <section className="result">
      <h1>Simulation result</h1>
      <ResultCard
        output={run.output}
        receipt={run.receipt}
        snapshot={run.snapshot}
        params={run.params}
      />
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
