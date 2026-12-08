import { LivePoolView } from "./LivePoolView.js";
import { useLivePool } from "./useLivePool.js";

/**
 * The route shell for a pool the catalogue does not name.
 *
 * Its only job is to load the address and hand the state to `LivePoolView`. The split
 * is the same one `ConfiguratorPage` makes: the view is pure, so every state —
 * loading, failure, a record with missing fields — can be rendered and asserted
 * without waiting on a network call.
 */
export function LivePoolPage({ pool }: { readonly pool: string }) {
  const live = useLivePool(pool);

  return <LivePoolView pool={pool} state={live.state} onRefresh={live.refresh} />;
}
