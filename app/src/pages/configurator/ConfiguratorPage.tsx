import { ConfiguratorScreen } from "./ConfiguratorScreen.js";
import { lookupForPool } from "../position/catalogue-lookup.js";
import { useSnapshotLookup } from "../position/useSnapshotLookup.js";

/**
 * The route shell for `#/size?pool=...`.
 *
 * Its only job is to load a snapshot and hand it to `ConfiguratorScreen`. The split
 * is not ceremony: `useSnapshotLookup` is a hook, so a page that rendered its own
 * states could only be tested by stubbing `fetch` and waiting for a second render
 * pass, and the state that needs pinning — "a ready load renders a form" — would be
 * the hardest one to reach.
 */
export function ConfiguratorPage({ pool }: { readonly pool: string | null }) {
  const load = useSnapshotLookup(lookupForPool(pool));

  return <ConfiguratorScreen load={load} />;
}
