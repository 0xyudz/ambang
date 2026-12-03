import { lookupForRef } from "../position/catalogue-lookup.js";
import { parsePositionQuery, requestRef } from "../position/position-link.js";
import { useSnapshotLookup } from "../position/useSnapshotLookup.js";
import { ResultScreen } from "./ResultScreen.js";

/**
 * The route shell for `#/result?pool=…&date=…&size=…&width=…&lookback=…&fee=…&costs=…`.
 *
 * Its only job is to parse the link, load the snapshot it means, and hand both to
 * `ResultScreen`. The states live there because they are worth testing without a
 * network stub — see the note in `ResultScreen.tsx`.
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
 */
export function ResultPage({ query }: { readonly query: string }) {
  const parsed = parsePositionQuery(query);
  const load = useSnapshotLookup(lookupForRef(parsed.ok ? requestRef(parsed.request) : null));

  return <ResultScreen parsed={parsed} load={load} />;
}
